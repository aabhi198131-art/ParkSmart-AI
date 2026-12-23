"""Single source of truth for current availability: computed from slot status rows in the database."""
from __future__ import annotations

import math
from datetime import datetime, time

from sqlalchemy import func
from sqlalchemy.orm import Session

from ..models import LOC_ACTIVE, ParkingLocation, ParkingSlot
from .settings_service import get_config

ROAD_FACTOR = 1.3  # straight-line -> approximate road distance
AVG_CITY_SPEED_KMH = 20.0


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = math.radians(lat2 - lat1), math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def estimated_travel_minutes(distance_km: float) -> float:
    """Rough estimate (no live traffic source): road factor x distance at an average city speed."""
    return distance_km * ROAD_FACTOR / AVG_CITY_SPEED_KMH * 60 + 2


def is_open(loc: ParkingLocation, at: datetime | time) -> bool:
    t = at.time() if isinstance(at, datetime) else at
    return loc.status == LOC_ACTIVE and loc.opening_time <= t <= loc.closing_time


def demand_level(occupancy_pct: float, db: Session | None = None) -> str:
    th = get_config(db, "demand_thresholds") if db is not None else {"moderate": 50, "high": 75, "critical": 90}
    if occupancy_pct >= th["critical"]:
        return "critical"
    if occupancy_pct >= th["high"]:
        return "high"
    if occupancy_pct >= th["moderate"]:
        return "moderate"
    return "low"


def _empty() -> dict:
    return {"total": 0, "available": 0, "occupied": 0, "reserved": 0, "disabled": 0, "by_type": {}}


def availability_map(db: Session, location_ids: list[int] | None = None) -> dict[int, dict]:
    q = db.query(ParkingSlot.location_id, ParkingSlot.vehicle_type, ParkingSlot.status, func.count()).group_by(
        ParkingSlot.location_id, ParkingSlot.vehicle_type, ParkingSlot.status
    )
    if location_ids is not None:
        q = q.filter(ParkingSlot.location_id.in_(location_ids))
    out: dict[int, dict] = {}
    for loc_id, vtype, status, n in q.all():
        a = out.setdefault(loc_id, _empty())
        a["total"] += n
        a[status] += n
        t = a["by_type"].setdefault(vtype, {"total": 0, "available": 0, "occupied": 0, "reserved": 0, "disabled": 0})
        t["total"] += n
        t[status] += n
    th = get_config(db, "demand_thresholds")
    for loc_id in location_ids or out.keys():
        a = out.setdefault(loc_id, _empty())
        usable = a["total"] - a["disabled"]
        a["occupancy_pct"] = round((a["occupied"] + a["reserved"]) / usable * 100, 1) if usable else 100.0
        pct = a["occupancy_pct"]
        a["demand_level"] = (
            "critical" if pct >= th["critical"] else "high" if pct >= th["high"] else "moderate" if pct >= th["moderate"] else "low"
        )
    return out


def location_availability(db: Session, loc: ParkingLocation) -> dict:
    return availability_map(db, [loc.id])[loc.id]


def type_available(av: dict, vehicle_type: str | None) -> int:
    if not vehicle_type:
        return av["available"]
    return av["by_type"].get(vehicle_type, {}).get("available", 0)


def type_share(av: dict, vehicle_type: str | None) -> float:
    """Share of currently free spaces usable by the vehicle type (used to scale facility-level forecasts)."""
    if not vehicle_type:
        return 1.0
    t = av["by_type"].get(vehicle_type)
    if not t:
        return 0.0
    if av["available"] > 0:
        return t["available"] / av["available"]
    usable = av["total"] - av["disabled"]
    return (t["total"] - t["disabled"]) / usable if usable else 0.0


def serialize_location(db: Session, loc: ParkingLocation, av: dict | None = None, at: datetime | None = None, **extra) -> dict:
    av = av or location_availability(db, loc)
    ev_slots = av["by_type"].get("ev", {}).get("total", 0)
    return {
        "id": loc.id,
        "name": loc.name,
        "address": loc.address,
        "city": loc.city,
        "latitude": loc.latitude,
        "longitude": loc.longitude,
        "total_capacity": loc.total_capacity,
        "hourly_price": loc.hourly_price,
        "bike_hourly_price": loc.bike_hourly_price,
        "opening_time": loc.opening_time,
        "closing_time": loc.closing_time,
        "vehicle_types": [v for v in loc.vehicle_types.split(",") if v],
        "ev_charging": loc.ev_charging,
        "ev_charger_status": loc.ev_charger_status,
        "ev_slots": ev_slots,
        "status": loc.status,
        "category": loc.category,
        "is_demo": loc.is_demo,
        "is_open_now": is_open(loc, at or datetime.now()),
        "availability": av,
        "created_at": loc.created_at,
        **extra,
    }


def price_for(loc: ParkingLocation, vehicle_type: str) -> float:
    return loc.bike_hourly_price if vehicle_type == "bike" else loc.hourly_price
