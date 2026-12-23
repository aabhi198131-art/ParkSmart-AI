from __future__ import annotations

import threading
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from ..ai import train_model
from ..ai.demand_analysis import demand_analytics, heatmap
from ..ai.prediction import arrival_risk, forecast_location, predictor, record_prediction
from ..ai.recommendation import recommend
from ..ai.savings import estimate_savings
from ..database import SessionLocal, get_db
from ..models import ParkingLocation, PredictionHistory, User
from ..schemas import SavingsIn
from ..security import get_current_user, require_admin
from ..services.availability_service import (
    estimated_travel_minutes,
    haversine_km,
    location_availability,
    type_available,
    type_share,
)
from ..services.settings_service import get_config

router = APIRouter(prefix="/api/ai", tags=["Artificial intelligence"])

training_state: dict = {"status": "idle", "started_at": None, "finished_at": None, "error": None}
_train_lock = threading.Lock()


def _loc(db: Session, location_id: int) -> ParkingLocation:
    loc = db.get(ParkingLocation, location_id)
    if loc is None:
        raise HTTPException(404, "Parking location not found")
    return loc


@router.get("/predict/{location_id}")
def predict(location_id: int, db: Session = Depends(get_db)):
    fc = forecast_location(db, _loc(db, location_id))
    record_prediction(db, fc)
    return fc.to_dict()


@router.get("/predictions")
def predictions_overview(db: Session = Depends(get_db)):
    out = []
    for loc in db.query(ParkingLocation).order_by(ParkingLocation.id).all():
        d = forecast_location(db, loc, with_recent=False).to_dict()
        d.pop("recent", None)
        d["status"] = loc.status
        out.append(d)
    return {"items": out, "model_version": predictor.version, "method": "random_forest" if predictor.ready else "baseline_seasonal"}


@router.get("/prediction-history")
def prediction_history(location_id: int | None = None, limit: int = Query(60, ge=1, le=500), db: Session = Depends(get_db)):
    q = db.query(PredictionHistory)
    if location_id:
        q = q.filter(PredictionHistory.location_id == location_id)
    rows = q.order_by(PredictionHistory.created_at.desc(), PredictionHistory.id.desc()).limit(limit).all()
    return [
        {"location_id": r.location_id, "horizon": r.prediction_horizon, "predicted_occupied": r.predicted_occupied,
         "predicted_available": r.predicted_available, "model_version": r.model_version, "created_at": r.created_at}
        for r in rows
    ]


@router.get("/recommend")
def recommend_parking(
    lat: float = Query(..., ge=-90, le=90, description="Destination latitude"),
    lng: float = Query(..., ge=-180, le=180, description="Destination longitude"),
    vehicle_type: str = Query("car", pattern="^(car|bike|ev)$"),
    arrival_in_min: float | None = Query(None, ge=0, le=24 * 60, description="Minutes until arrival"),
    origin_lat: float | None = Query(None, ge=-90, le=90),
    origin_lng: float | None = Query(None, ge=-180, le=180),
    duration_hours: float = Query(2.0, gt=0, le=12),
    max_price: float | None = Query(None, ge=0),
    max_distance: float | None = Query(None, gt=0, le=50),
    ev_required: bool = False,
    preference: str | None = Query(None, pattern="^(balanced|nearest|cheapest|availability)$"),
    limit: int = Query(10, ge=1, le=50),
    db: Session = Depends(get_db),
):
    origin = (origin_lat, origin_lng) if origin_lat is not None and origin_lng is not None else None
    return recommend(db, lat=lat, lng=lng, vehicle_type=vehicle_type, arrival_in_min=arrival_in_min, origin=origin,
                     duration_hours=duration_hours, max_price=max_price, max_distance_km=max_distance,
                     ev_required=ev_required, preference=preference, limit=limit)


@router.get("/arrival")
def arrival_intelligence(
    location_id: int,
    travel_minutes: float | None = Query(None, ge=0, le=240),
    origin_lat: float | None = Query(None, ge=-90, le=90),
    origin_lng: float | None = Query(None, ge=-180, le=180),
    vehicle_type: str = Query("car", pattern="^(car|bike|ev)$"),
    db: Session = Depends(get_db),
):
    """PARKING ARRIVAL INTELLIGENCE: expected free spaces when you arrive + risk of finding the facility full."""
    loc = _loc(db, location_id)
    if travel_minutes is None:
        if origin_lat is None or origin_lng is None:
            raise HTTPException(422, "Provide travel_minutes or origin_lat/origin_lng")
        travel_minutes = estimated_travel_minutes(haversine_km(origin_lat, origin_lng, loc.latitude, loc.longitude))
    av = location_availability(db, loc)
    fc = forecast_location(db, loc, with_recent=False)
    risk = arrival_risk(fc, travel_minutes, vehicle_type, type_share(av, vehicle_type))
    alternative = None
    if risk["risk_level"] != "low" or loc.status != "active":
        rec = recommend(db, lat=loc.latitude, lng=loc.longitude, vehicle_type=vehicle_type,
                        arrival_in_min=travel_minutes, exclude_ids={loc.id}, limit=3)
        safer = [r for r in rec["results"] if r["arrival"]["risk_level"] == "low"] or rec["results"]
        if safer:
            a = safer[0]
            alternative = {k: a[k] for k in ("location_id", "name", "distance_km", "hourly_price", "predicted_free_at_arrival", "score")}
            alternative["arrival"] = a["arrival"]
    if loc.status != "active":
        text = f"{loc.name} is currently {loc.status}. Consider the nearby alternative."
    elif risk["risk_level"] == "low":
        text = (f"Based on your estimated arrival in {travel_minutes:.0f} min and historical demand, about "
                f"{risk['expected_free_at_arrival']} suitable space(s) are expected to be free. Risk of finding it full is low.")
    else:
        text = (f"Based on the estimated arrival time ({travel_minutes:.0f} min) and historical demand, this facility may have "
                f"limited availability (~{risk['expected_free_at_arrival']} free, {risk['probability_full'] * 100:.0f}% chance of being full).")
        if alternative:
            text += f" Consider the nearby alternative {alternative['name']} ({alternative['distance_km']} km away)."
        text += " Booking a slot now guarantees your space."
    return {
        "location_id": loc.id,
        "location_name": loc.name,
        "vehicle_type": vehicle_type,
        "available_now": type_available(av, vehicle_type),
        **risk,
        "predicted_arrival_time": (fc.generated_at + timedelta(minutes=travel_minutes)).replace(microsecond=0).isoformat(),
        "alternative": alternative,
        "explanation": text,
        "is_estimate": True,
        "disclaimer": "Travel time is a rough distance-based estimate (no live traffic source). Availability at arrival is an ML estimate.",
    }


@router.get("/demand-analytics")
def demand(days: int = Query(28, ge=1, le=90), db: Session = Depends(get_db)):
    return demand_analytics(db, days)


@router.get("/heatmap")
def demand_heatmap(db: Session = Depends(get_db)):
    return heatmap(db)


@router.get("/model-metrics")
def model_metrics():
    return {
        "ready": predictor.ready,
        "model_version": predictor.version,
        "method": "random_forest" if predictor.ready else "baseline_seasonal",
        "load_error": predictor.load_error,
        "metadata": predictor.metadata,
        "training": training_state,
        "baseline_description": "Seasonal persistence: current occupancy shifted by the historical change expected over the horizon.",
    }


def _train_job() -> None:
    db = SessionLocal()
    try:
        train_model.train_from_db(db)
        predictor.load()
        training_state.update(status="completed", finished_at=datetime.now().isoformat(), error=None)
    except Exception as exc:
        training_state.update(status="failed", finished_at=datetime.now().isoformat(), error=str(exc))
    finally:
        db.close()
        _train_lock.release()


def start_training(background: bool = True) -> bool:
    if not _train_lock.acquire(blocking=False):
        return False
    training_state.update(status="training", started_at=datetime.now().isoformat(), finished_at=None, error=None)
    if background:
        threading.Thread(target=_train_job, name="parksmart-train", daemon=True).start()
    else:
        _train_job()
    return True


@router.post("/train", status_code=202)
def retrain(_: User = Depends(require_admin)):
    if not start_training():
        raise HTTPException(409, "Model training is already in progress")
    return {"status": "training", "message": "Retraining started on all ParkingHistory records (synthetic + live)."}


@router.get("/savings/defaults")
def savings_defaults(db: Session = Depends(get_db)):
    return get_config(db, "savings_assumptions")


@router.post("/savings")
def savings(data: SavingsIn):
    return estimate_savings(**data.model_dump())


@router.get("/savings/me")
def my_savings(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    from ..models import B_COMPLETED, B_CONFIRMED, Booking

    trips = db.query(Booking).filter(Booking.user_id == user.id, Booking.status.in_([B_COMPLETED, B_CONFIRMED])).count()
    a = get_config(db, "savings_assumptions")
    est = estimate_savings(a["search_time_without_min"], a["search_time_with_min"], a["cruising_speed_kmh"],
                           a["fuel_consumption_l_per_100km"], a["fuel_price_per_l"], trips_per_month=trips)
    return {"trips": trips, "total": est["monthly"], "per_trip": est["per_trip"], "assumptions": a,
            "disclaimer": est["disclaimer"]}
