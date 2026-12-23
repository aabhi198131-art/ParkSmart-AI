from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from ..ai.prediction import forecast_location
from ..ai.recommendation import recommend
from ..database import get_db
from ..demo_data import DEMO_CITY, DEMO_LANDMARKS
from ..models import ParkingLocation, User
from ..schemas import LocationCreate, LocationOut, LocationUpdate
from ..security import require_admin
from ..services import parking_service
from ..services.availability_service import availability_map, haversine_km, price_for, serialize_location, type_available

router = APIRouter(prefix="/api/parking", tags=["Parking locations"])
map_router = APIRouter(prefix="/api/map", tags=["Map"])


def _get_location(db: Session, location_id: int) -> ParkingLocation:
    loc = db.get(ParkingLocation, location_id)
    if loc is None:
        raise HTTPException(404, "Parking location not found")
    return loc


@router.get("/locations")
def list_locations(
    q: str | None = Query(None, description="Search name, address or city"),
    lat: float | None = Query(None, ge=-90, le=90, description="Destination latitude"),
    lng: float | None = Query(None, ge=-180, le=180, description="Destination longitude"),
    vehicle_type: str | None = Query(None, pattern="^(car|bike|ev)$"),
    ev: bool = Query(False, description="Only facilities with operational EV charging"),
    max_price: float | None = Query(None, ge=0),
    max_distance: float | None = Query(None, gt=0, description="km from destination"),
    status: str | None = Query(None, pattern="^(active|closed|maintenance)$"),
    open_now: bool = False,
    available_only: bool = False,
    sort: str = Query("distance", pattern="^(distance|price|availability|score|name)$"),
    with_predictions: bool = False,
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
):
    query = db.query(ParkingLocation)
    if q:
        like = f"%{q.lower()}%"
        query = query.filter(or_(func.lower(ParkingLocation.name).like(like), func.lower(ParkingLocation.address).like(like),
                                 func.lower(ParkingLocation.city).like(like)))
    if status:
        query = query.filter(ParkingLocation.status == status)
    if ev:
        query = query.filter(ParkingLocation.ev_charging.is_(True), ParkingLocation.ev_charger_status == "operational")
    locs = query.all()
    avail = availability_map(db, [l.id for l in locs])
    has_point = lat is not None and lng is not None
    scores: dict[int, float] = {}
    if sort == "score" and has_point:
        rec = recommend(db, lat=lat, lng=lng, vehicle_type=vehicle_type or "car", ev_required=ev,
                        max_distance_km=max_distance or 50, limit=1000)
        scores = {r["location_id"]: r["score"] for r in rec["results"]}

    items = []
    for loc in locs:
        av = avail[loc.id]
        if vehicle_type and vehicle_type not in loc.vehicle_types.split(",") and not (vehicle_type == "ev" and "car" in loc.vehicle_types):
            continue
        price = price_for(loc, vehicle_type or "car")
        if max_price is not None and price > max_price:
            continue
        dist = round(haversine_km(lat, lng, loc.latitude, loc.longitude), 2) if has_point else None
        if max_distance is not None and dist is not None and dist > max_distance:
            continue
        data = serialize_location(db, loc, av, distance_km=dist, recommendation_score=scores.get(loc.id))
        if open_now and not data["is_open_now"]:
            continue
        if available_only and (type_available(av, vehicle_type) == 0 or loc.status != "active"):
            continue
        if with_predictions:
            fc = forecast_location(db, loc, with_recent=False)
            data["predicted_available_60"] = fc.available_at(60)
        items.append(data)

    key = {
        "distance": lambda d: (d["distance_km"] is None, d["distance_km"] or 0, d["name"]),
        "price": lambda d: (price_for_d(d, vehicle_type), d["name"]),
        "availability": lambda d: (-type_available(d["availability"], vehicle_type), d["name"]),
        "score": lambda d: (d["recommendation_score"] is None, -(d["recommendation_score"] or 0), d["name"]),
        "name": lambda d: d["name"],
    }[sort]
    items.sort(key=key)
    total = len(items)
    page_items = items[(page - 1) * page_size: page * page_size]
    return {
        "items": [LocationOut.model_validate(i) for i in page_items],
        "total": total,
        "page": page,
        "page_size": page_size,
        "data_note": "Demonstration facilities with database-tracked availability (simulated events) – not verified real-time data.",
    }


def price_for_d(d: dict, vehicle_type: str | None) -> float:
    return d["bike_hourly_price"] if vehicle_type == "bike" else d["hourly_price"]


@router.get("/locations/{location_id}")
def get_location(location_id: int, db: Session = Depends(get_db)):
    loc = _get_location(db, location_id)
    data = LocationOut.model_validate(serialize_location(db, loc)).model_dump()
    fc = forecast_location(db, loc, with_recent=False).to_dict()
    data["forecast"] = {k: fc[k] for k in ("horizons", "trend", "explanation", "method", "model_version", "disclaimer")}
    return data


@router.post("/locations", response_model=LocationOut, status_code=201)
def create_location(data: LocationCreate, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    loc = parking_service.create_location(db, data)
    return serialize_location(db, loc)


@router.put("/locations/{location_id}", response_model=LocationOut)
def update_location(location_id: int, data: LocationUpdate, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    loc = parking_service.update_location(db, _get_location(db, location_id), data)
    return serialize_location(db, loc)


@router.delete("/locations/{location_id}", status_code=204)
def delete_location(location_id: int, force: bool = False, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    parking_service.delete_location(db, _get_location(db, location_id), force=force)


# ------------------------------------------------------------------------------------------ map
@map_router.get("/locations")
def map_locations(db: Session = Depends(get_db)):
    locs = db.query(ParkingLocation).all()
    avail = availability_map(db, [l.id for l in locs])
    out = []
    for loc in locs:
        av = avail[loc.id]
        out.append({
            "id": loc.id, "name": loc.name, "address": loc.address, "latitude": loc.latitude, "longitude": loc.longitude,
            "status": loc.status, "hourly_price": loc.hourly_price, "bike_hourly_price": loc.bike_hourly_price,
            "total": av["total"], "available": av["available"], "occupied": av["occupied"], "reserved": av["reserved"],
            "occupancy_pct": av["occupancy_pct"], "demand_level": av["demand_level"], "ev_charging": loc.ev_charging,
            "is_demo": loc.is_demo,
        })
    return {"locations": out, "note": f"Illustrative demonstration facilities around {DEMO_CITY['name']}."}


@map_router.get("/destinations")
def destinations():
    return {"destinations": DEMO_LANDMARKS, "city": DEMO_CITY,
            "note": f"{DEMO_CITY['name']} landmarks (OpenStreetMap data) used as demo destinations."}
