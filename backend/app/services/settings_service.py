"""System configuration stored in the SystemConfiguration table (JSON values with defaults)."""
from __future__ import annotations

import json
from copy import deepcopy

from fastapi import HTTPException
from sqlalchemy.orm import Session

from ..models import SystemConfiguration

DEFAULTS: dict = {
    "recommendation_weights": {"availability": 0.40, "distance": 0.35, "price": 0.25},
    "demand_thresholds": {"moderate": 50, "high": 75, "critical": 90},
    "max_search_distance_km": 5.0,
    "availability_saturation_spaces": 10,
    "savings_assumptions": {
        "search_time_without_min": 15,
        "search_time_with_min": 4,
        "cruising_speed_kmh": 12,
        "fuel_consumption_l_per_100km": 9,
        "fuel_price_per_l": 102.9,
    },
    "simulation_seed": 42,
    "pending_booking_expiry_min": 10,
}

_cache: dict | None = None


def _load(db: Session) -> dict:
    global _cache
    if _cache is None:
        values = deepcopy(DEFAULTS)
        for row in db.query(SystemConfiguration).all():
            try:
                values[row.configuration_key] = json.loads(row.configuration_value)
            except json.JSONDecodeError:
                continue
        _cache = values
    return _cache


def invalidate_cache() -> None:
    global _cache
    _cache = None


def get_config(db: Session | None, key: str):
    if db is None:
        return deepcopy(DEFAULTS[key])
    return deepcopy(_load(db).get(key, DEFAULTS.get(key)))


def all_config(db: Session) -> dict:
    return deepcopy(_load(db))


def _validate(key: str, value):
    if key not in DEFAULTS:
        raise HTTPException(400, f"Unknown setting '{key}'")
    if key == "recommendation_weights":
        if set(value) != {"availability", "distance", "price"} or any(float(v) < 0 for v in value.values()):
            raise HTTPException(422, "Weights need non-negative availability, distance and price values")
        total = sum(float(v) for v in value.values())
        if total <= 0:
            raise HTTPException(422, "At least one weight must be positive")
        return {k: round(float(v) / total, 4) for k, v in value.items()}
    if key == "demand_thresholds":
        m, h, c = float(value["moderate"]), float(value["high"]), float(value["critical"])
        if not 0 < m < h < c <= 100:
            raise HTTPException(422, "Thresholds must satisfy 0 < moderate < high < critical <= 100")
        return {"moderate": m, "high": h, "critical": c}
    if key in ("max_search_distance_km",):
        v = float(value)
        if not 0.5 <= v <= 50:
            raise HTTPException(422, "Max search distance must be between 0.5 and 50 km")
        return v
    if key in ("availability_saturation_spaces", "simulation_seed", "pending_booking_expiry_min"):
        v = int(value)
        if v < 1:
            raise HTTPException(422, f"{key} must be positive")
        return v
    if key == "savings_assumptions":
        merged = {**DEFAULTS[key], **{k: float(v) for k, v in value.items() if k in DEFAULTS[key]}}
        if any(v < 0 for v in merged.values()):
            raise HTTPException(422, "Savings assumptions must be non-negative")
        return merged
    return value


def update_config(db: Session, values: dict) -> dict:
    for key, value in values.items():
        clean = _validate(key, value)
        row = db.query(SystemConfiguration).filter_by(configuration_key=key).first()
        if row is None:
            row = SystemConfiguration(configuration_key=key, configuration_value=json.dumps(clean))
            db.add(row)
        else:
            row.configuration_value = json.dumps(clean)
    db.commit()
    invalidate_cache()
    return all_config(db)
