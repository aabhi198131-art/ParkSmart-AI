"""PARKING DEMAND INTELLIGENCE + SMART PARKING HEATMAP.

Aggregates ParkingHistory (synthetic demo history + live snapshots) and the current database state.
"""
from __future__ import annotations

from datetime import timedelta

import pandas as pd
from sqlalchemy.orm import Session

from ..models import LOC_ACTIVE, ParkingHistory, ParkingLocation, now as _now
from ..services.availability_service import availability_map, haversine_km
from ..services.settings_service import get_config
from .prediction import forecast_location


def classify(pct: float, th: dict) -> str:
    if pct >= th["critical"]:
        return "critical"
    if pct >= th["high"]:
        return "high"
    if pct >= th["moderate"]:
        return "moderate"
    return "low"


def _history_frame(db: Session, days: int) -> pd.DataFrame:
    since = _now() - timedelta(days=days)
    rows = (
        db.query(ParkingHistory.location_id, ParkingHistory.timestamp, ParkingHistory.total_capacity,
                 ParkingHistory.occupied_count, ParkingHistory.source)
        .filter(ParkingHistory.timestamp >= since)
        .all()
    )
    df = pd.DataFrame(rows, columns=["location_id", "timestamp", "capacity", "occupied", "source"])
    if df.empty:
        return df
    df["timestamp"] = pd.to_datetime(df["timestamp"])
    df["hour"] = df["timestamp"].dt.hour
    df["weekend"] = df["timestamp"].dt.day_of_week >= 5
    df["date"] = df["timestamp"].dt.date
    return df


def demand_analytics(db: Session, days: int = 28) -> dict:
    th = get_config(db, "demand_thresholds")
    locs = {l.id: l for l in db.query(ParkingLocation).all()}
    df = _history_frame(db, days)
    out: dict = {"window_days": days, "thresholds": th, "data_sources": {}}
    if df.empty:
        out.update({"hourly_profile": [], "peak_hours": [], "locations": [], "daily_trend": [], "weekday_vs_weekend": {}})
    else:
        out["data_sources"] = df["source"].value_counts().to_dict()

        def pct(g):
            return float(g["occupied"].sum() / max(g["capacity"].sum(), 1) * 100)

        hourly = []
        for h in range(24):
            row = {"hour": h, "label": f"{h:02d}:00"}
            for wk, name in ((False, "weekday"), (True, "weekend")):
                g = df[(df["hour"] == h) & (df["weekend"] == wk)]
                row[name] = round(pct(g), 1) if len(g) else None
            hourly.append(row)
        out["hourly_profile"] = hourly
        wd = sorted((r for r in hourly if r["weekday"] is not None), key=lambda r: -r["weekday"])
        we = sorted((r for r in hourly if r["weekend"] is not None), key=lambda r: -r["weekend"])
        out["peak_hours"] = {
            "weekday": [{"hour": r["label"], "occupancy_pct": r["weekday"]} for r in wd[:3]],
            "weekend": [{"hour": r["label"], "occupancy_pct": r["weekend"]} for r in we[:3]],
        }
        out["weekday_vs_weekend"] = {
            "weekday_avg_pct": round(pct(df[~df["weekend"]]), 1) if (~df["weekend"]).any() else None,
            "weekend_avg_pct": round(pct(df[df["weekend"]]), 1) if df["weekend"].any() else None,
        }
        daily = df.groupby("date").apply(pct, include_groups=False).tail(14)
        out["daily_trend"] = [{"date": str(d), "occupancy_pct": round(v, 1)} for d, v in daily.items()]

        loc_rows = []
        for loc_id, g in df.groupby("location_id"):
            if loc_id not in locs:
                continue
            by_hour = g.groupby("hour").apply(pct, include_groups=False)
            avg = pct(g)
            loc_rows.append(
                {
                    "location_id": int(loc_id),
                    "name": locs[loc_id].name,
                    "avg_occupancy_pct": round(avg, 1),
                    "peak_hour": f"{int(by_hour.idxmax()):02d}:00",
                    "peak_occupancy_pct": round(float(by_hour.max()), 1),
                    "weekday_avg_pct": round(pct(g[~g["weekend"]]), 1) if (~g["weekend"]).any() else None,
                    "weekend_avg_pct": round(pct(g[g["weekend"]]), 1) if g["weekend"].any() else None,
                    "utilization_class": classify(float(by_hour.max()), th),
                }
            )
        loc_rows.sort(key=lambda r: -r["avg_occupancy_pct"])
        out["locations"] = loc_rows
        out["high_demand_locations"] = [r["name"] for r in loc_rows if r["utilization_class"] in ("high", "critical")]
        out["low_demand_locations"] = [r["name"] for r in loc_rows if r["utilization_class"] in ("low", "moderate")]
    out["current"] = heatmap(db)["locations"]
    dist = {"low": 0, "moderate": 0, "high": 0, "critical": 0}
    for r in out["current"]:
        dist[r["demand_level"]] += 1
    out["current_distribution"] = dist
    return out


def heatmap(db: Session) -> dict:
    th = get_config(db, "demand_thresholds")
    locs = db.query(ParkingLocation).all()
    avail = availability_map(db, [l.id for l in locs])
    rows = []
    for loc in locs:
        av = avail[loc.id]
        fc = forecast_location(db, loc, with_recent=False)
        p60 = fc.to_dict()["horizons"][-1]
        rows.append(
            {
                "location_id": loc.id,
                "name": loc.name,
                "latitude": loc.latitude,
                "longitude": loc.longitude,
                "status": loc.status,
                "capacity": av["total"],
                "available": av["available"] if loc.status == LOC_ACTIVE else 0,
                "occupancy_pct": av["occupancy_pct"] if loc.status == LOC_ACTIVE else 100.0,
                "demand_level": classify(av["occupancy_pct"], th) if loc.status == LOC_ACTIVE else "critical",
                "predicted_occupancy_pct_60": p60["predicted_occupancy_pct"],
                "predicted_available_60": p60["predicted_available"],
                "predicted_demand_level": classify(p60["predicted_occupancy_pct"], th) if loc.status == LOC_ACTIVE else "critical",
                "trend": fc.trend,
                "prediction_method": fc.method,
            }
        )
    order = {"low": 0, "moderate": 1, "high": 2, "critical": 3}
    for r in rows:
        r["recommended_alternative"] = None
        if r["demand_level"] in ("high", "critical") or r["predicted_demand_level"] in ("high", "critical"):
            alts = [
                o for o in rows
                if o["location_id"] != r["location_id"] and o["status"] == LOC_ACTIVE and o["available"] > 0
                and order[o["predicted_demand_level"]] < max(order[r["predicted_demand_level"]], order[r["demand_level"]])
                and o["demand_level"] != "critical"
            ]
            if alts:
                best = min(alts, key=lambda o: haversine_km(r["latitude"], r["longitude"], o["latitude"], o["longitude"]))
                r["recommended_alternative"] = {
                    "location_id": best["location_id"],
                    "name": best["name"],
                    "distance_km": round(haversine_km(r["latitude"], r["longitude"], best["latitude"], best["longitude"]), 2),
                    "available": best["available"],
                    "demand_level": best["demand_level"],
                }
    return {
        "generated_at": _now().isoformat(),
        "thresholds": th,
        "legend": {"low": "green", "moderate": "yellow", "high": "orange", "critical": "red"},
        "locations": rows,
        "note": "Demand levels are computed from the current database state; predicted levels from the ML forecast. Demo data.",
    }
