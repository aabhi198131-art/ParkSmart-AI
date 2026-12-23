"""SMART PARKING RECOMMENDATION ENGINE – explainable weighted multi-criteria scoring.

score = 100 x (w_avail * S_availability + w_dist * S_distance + w_price * S_price)

S_availability = 0.6 * min(1, F / saturation) + 0.4 * (F / type_capacity)
    F = ML-predicted free spaces (for the vehicle type) at the driver's estimated arrival time.
    The saturation term means "10+ free spaces is comfortably enough", so the engine does NOT simply
    pick the facility with the most empty spaces.
S_distance     = max(0, 1 - d / max_distance)        d = straight-line km from destination
S_price        = 1 - (p - p_min) / (p_max - p_min)   across eligible candidates (1.0 if all equal)
"""
from __future__ import annotations

from datetime import datetime, timedelta

from sqlalchemy.orm import Session

from ..models import LOC_ACTIVE, ParkingLocation, now as _now
from ..services.availability_service import (
    availability_map,
    estimated_travel_minutes,
    haversine_km,
    price_for,
    type_available,
    type_share,
)
from ..services.settings_service import get_config
from .prediction import arrival_risk, forecast_location

PREFERENCE_WEIGHTS = {
    "nearest": {"availability": 0.25, "distance": 0.60, "price": 0.15},
    "cheapest": {"availability": 0.25, "distance": 0.20, "price": 0.55},
    "availability": {"availability": 0.65, "distance": 0.20, "price": 0.15},
}
METHODOLOGY = (
    "Weighted multi-criteria score computed on the server: availability (ML-predicted free spaces at your "
    "estimated arrival), distance from destination and hourly price. Facilities that are closed, incompatible "
    "with your vehicle, above your price/distance limits or predicted to be full are excluded."
)


def _explain(c: dict) -> str:
    s = c["scores"]
    good, weak = [], []
    if s["distance"] >= 0.75:
        good.append(f"a short distance ({c['distance_km']:.1f} km from your destination)")
    elif s["distance"] < 0.35:
        weak.append(f"it is farther away ({c['distance_km']:.1f} km)")
    if s["availability"] >= 0.6:
        good.append(f"sufficient availability (~{c['predicted_free_at_arrival']} spaces expected free on arrival)")
    elif s["availability"] < 0.3:
        weak.append(f"limited availability (~{c['predicted_free_at_arrival']} free expected)")
    if s["price"] >= 0.6:
        good.append(f"a competitive hourly price (₹{c['hourly_price']:.0f}/h)")
    elif s["price"] < 0.3:
        weak.append(f"a higher price (₹{c['hourly_price']:.0f}/h)")
    if not good:
        top = max(s, key=lambda k: s[k] * c["weights"][k])
        good.append({"distance": "the best distance trade-off", "availability": "the best availability trade-off",
                     "price": "the best price trade-off"}[top] + " among remaining options")
    text = "This location is recommended because it offers " + (
        ", ".join(good[:-1]) + " and " + good[-1] if len(good) > 1 else good[0]
    ) + "."
    if weak:
        text += " Trade-off: " + " and ".join(weak) + "."
    if c["arrival"]["risk_level"] != "low":
        text += f" Arrival risk is {c['arrival']['risk_level']} – booking ahead is advised."
    return text


def resolve_weights(db: Session, preference: str | None, custom: dict | None = None) -> dict:
    if custom:
        total = sum(custom.values()) or 1
        return {k: round(v / total, 4) for k, v in custom.items()}
    if preference and preference in PREFERENCE_WEIGHTS:
        return dict(PREFERENCE_WEIGHTS[preference])
    return get_config(db, "recommendation_weights")


def recommend(
    db: Session,
    *,
    lat: float,
    lng: float,
    vehicle_type: str | None = "car",
    arrival_in_min: float | None = None,
    origin: tuple[float, float] | None = None,
    duration_hours: float = 2.0,
    max_price: float | None = None,
    max_distance_km: float | None = None,
    ev_required: bool = False,
    preference: str | None = None,
    weights: dict | None = None,
    limit: int = 10,
    exclude_ids: set[int] | None = None,
    at: datetime | None = None,
) -> dict:
    now = at or _now()
    w = resolve_weights(db, preference, weights)
    max_d = max_distance_km or get_config(db, "max_search_distance_km")
    sat = get_config(db, "availability_saturation_spaces")
    locs = db.query(ParkingLocation).all()
    avail = availability_map(db, [l.id for l in locs])

    candidates, excluded = [], []
    for loc in locs:
        if exclude_ids and loc.id in exclude_ids:
            continue
        av = avail[loc.id]
        d = haversine_km(lat, lng, loc.latitude, loc.longitude)
        if origin:
            travel = estimated_travel_minutes(haversine_km(origin[0], origin[1], loc.latitude, loc.longitude))
        elif arrival_in_min is not None:
            travel = float(arrival_in_min)
        else:
            travel = 15.0
        arrival_dt = now + timedelta(minutes=travel)
        price = price_for(loc, vehicle_type or "car")
        reason = None
        types = loc.vehicle_types.split(",")
        if loc.status != LOC_ACTIVE:
            reason = f"Facility is {loc.status}"
        elif vehicle_type and vehicle_type not in types and not (vehicle_type == "ev" and "car" in types):
            reason = f"No {vehicle_type} parking"
        elif ev_required and not (loc.ev_charging and loc.ev_charger_status == "operational"):
            reason = "No operational EV charging"
        elif not (loc.opening_time <= arrival_dt.time() <= loc.closing_time):
            reason = f"Closed at your arrival time (hours {loc.opening_time:%H:%M}–{loc.closing_time:%H:%M})"
        elif d > max_d:
            reason = f"Beyond {max_d:g} km search radius"
        elif max_price is not None and price > max_price:
            reason = f"Price ₹{price:.0f}/h exceeds your limit"
        if reason:
            excluded.append({"location_id": loc.id, "name": loc.name, "reason": reason, "distance_km": round(d, 2)})
            continue

        # EVs may also use regular car bays; when EV charging is required only EV bays count.
        vt = vehicle_type
        if vehicle_type == "ev" and not ev_required:
            free_now = type_available(av, "ev") + type_available(av, "car")
            share = type_share(av, "ev") + type_share(av, "car")
            type_cap = sum(av["by_type"].get(t, {}).get("total", 0) for t in ("ev", "car"))
        else:
            free_now = type_available(av, vt)
            share = type_share(av, vt)
            type_cap = av["by_type"].get(vt, {}).get("total", 0) if vt else av["total"]
        fc = forecast_location(db, loc, at=now, with_recent=False)
        risk = arrival_risk(fc, travel, vehicle_type, share)
        free_arrival = risk["expected_free_at_arrival"]
        if free_now == 0 and free_arrival == 0:
            excluded.append({"location_id": loc.id, "name": loc.name, "reason": "Full now and predicted full on arrival",
                             "distance_km": round(d, 2)})
            continue
        candidates.append(
            {
                "location_id": loc.id,
                "name": loc.name,
                "address": loc.address,
                "latitude": loc.latitude,
                "longitude": loc.longitude,
                "distance_km": round(d, 2),
                "walking_minutes": round(d * 1.25 / 4.5 * 60),
                "estimated_travel_minutes": round(travel, 1),
                "hourly_price": price,
                "estimated_cost": round(price * duration_hours, 2),
                "available_now": free_now,
                "type_capacity": type_cap,
                "predicted_free_at_arrival": free_arrival,
                "predicted_available": {f"{h['minutes']}": h["predicted_available"] for h in fc.to_dict()["horizons"]},
                "occupancy_pct": av["occupancy_pct"],
                "demand_level": av["demand_level"],
                "ev_charging": loc.ev_charging and loc.ev_charger_status == "operational",
                "arrival": risk,
                "prediction_method": fc.method,
                "_free_ratio": free_arrival / type_cap if type_cap else 0,
            }
        )

    if candidates:
        prices = [c["hourly_price"] for c in candidates]
        pmin, pmax = min(prices), max(prices)
        for c in candidates:
            s_av = 0.6 * min(1.0, c["predicted_free_at_arrival"] / sat) + 0.4 * min(c.pop("_free_ratio"), 1.0)
            s_d = max(0.0, 1 - c["distance_km"] / max_d)
            s_p = 1.0 if pmax == pmin else 1 - (c["hourly_price"] - pmin) / (pmax - pmin)
            c["scores"] = {"availability": round(s_av, 3), "distance": round(s_d, 3), "price": round(s_p, 3)}
            c["weights"] = w
            c["contributions"] = {k: round(c["scores"][k] * w[k] * 100, 1) for k in w}
            c["score"] = round(sum(c["contributions"].values()), 1)
        candidates.sort(key=lambda c: (-c["score"], c["distance_km"]))
        for i, c in enumerate(candidates, 1):
            c["rank"] = i
            c["explanation"] = _explain(c)
    return {
        "generated_at": now.isoformat(),
        "destination": {"latitude": lat, "longitude": lng},
        "vehicle_type": vehicle_type,
        "weights": w,
        "max_distance_km": max_d,
        "results": candidates[:limit],
        "excluded": excluded,
        "methodology": METHODOLOGY,
        "is_estimate": True,
    }
