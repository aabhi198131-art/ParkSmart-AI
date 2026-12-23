from __future__ import annotations

import csv
import io
from datetime import date, datetime, timedelta

import pandas as pd
from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..ai.prediction import forecast_location
from ..database import get_db
from ..models import (
    ACTIVE_BOOKING_STATUSES,
    B_CANCELLED,
    B_COMPLETED,
    B_CONFIRMED,
    Booking,
    ParkingHistory,
    ParkingLocation,
    User,
    now as _now,
)
from ..schemas import SettingsUpdate
from ..security import get_current_user, require_admin
from ..services import booking_service
from ..services.availability_service import availability_map
from ..services.settings_service import all_config, update_config

router = APIRouter(prefix="/api/admin", tags=["Admin analytics"], dependencies=[Depends(require_admin)])
dashboard_router = APIRouter(prefix="/api/dashboard", tags=["Dashboard"])

REVENUE_STATUSES = (B_CONFIRMED, B_COMPLETED)


def _totals(db: Session) -> dict:
    locs = db.query(ParkingLocation).all()
    avail = availability_map(db, [l.id for l in locs])
    t = {"locations": len(locs), "total": 0, "available": 0, "occupied": 0, "reserved": 0, "disabled": 0}
    for a in avail.values():
        for k in ("total", "available", "occupied", "reserved", "disabled"):
            t[k] += a[k]
    usable = t["total"] - t["disabled"]
    t["occupancy_pct"] = round((t["occupied"] + t["reserved"]) / usable * 100, 1) if usable else 0.0
    return t | {"_locs": locs, "_avail": avail}


@dashboard_router.get("/summary")
def summary(db: Session = Depends(get_db)):
    """Public city-wide availability summary (demo data)."""
    t = _totals(db)
    locs, avail = t.pop("_locs"), t.pop("_avail")
    levels = {"low": 0, "moderate": 0, "high": 0, "critical": 0}
    for l in locs:
        levels[avail[l.id]["demand_level"]] += 1
    return t | {"demand_distribution": levels, "generated_at": _now().isoformat(),
                "data_note": "Database availability of demonstration facilities (updated by bookings and simulated events)."}


@dashboard_router.get("/driver")
def driver_dashboard(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    booking_service.run_maintenance(db)
    active = (db.query(Booking).filter(Booking.user_id == user.id, Booking.status.in_(ACTIVE_BOOKING_STATUSES))
              .order_by(Booking.booking_date, Booking.start_time).all())
    recent = db.query(Booking).filter(Booking.user_id == user.id).order_by(Booking.created_at.desc()).limit(5).all()
    spent = db.query(func.coalesce(func.sum(Booking.total_price), 0)).filter(
        Booking.user_id == user.id, Booking.status.in_(REVENUE_STATUSES)).scalar()
    total = db.query(Booking).filter(Booking.user_id == user.id).count()
    return {
        "active_bookings": [booking_service.booking_out(b) for b in active],
        "recent_bookings": [booking_service.booking_out(b) for b in recent],
        "total_bookings": total,
        "estimated_spend": round(float(spent), 2),
    }


@router.get("/overview")
def overview(db: Session = Depends(get_db)):
    booking_service.run_maintenance(db)
    t = _totals(db)
    locs, avail = t.pop("_locs"), t.pop("_avail")
    today = date.today()
    by_status = dict(db.query(Booking.status, func.count()).group_by(Booking.status).all())
    revenue_total = db.query(func.coalesce(func.sum(Booking.total_price), 0)).filter(Booking.status.in_(REVENUE_STATUSES)).scalar()
    revenue_today = db.query(func.coalesce(func.sum(Booking.total_price), 0)).filter(
        Booking.status.in_(REVENUE_STATUSES), Booking.booking_date == today).scalar()
    bookings_today = db.query(Booking).filter(Booking.booking_date == today).count()
    loc_rows = []
    for l in locs:
        a = avail[l.id]
        fc = forecast_location(db, l, with_recent=False)
        loc_rows.append({
            "location_id": l.id, "name": l.name, "status": l.status, "total": a["total"], "available": a["available"],
            "occupied": a["occupied"], "reserved": a["reserved"], "disabled": a["disabled"],
            "occupancy_pct": a["occupancy_pct"], "demand_level": a["demand_level"],
            "predicted_available_60": fc.available_at(60), "trend": fc.trend,
        })
    loc_rows.sort(key=lambda r: -r["occupancy_pct"])
    return {
        "metrics": {
            "total_locations": t["locations"],
            "total_spaces": t["total"],
            "available_spaces": t["available"],
            "occupied_spaces": t["occupied"],
            "reserved_spaces": t["reserved"],
            "disabled_spaces": t["disabled"],
            "active_bookings": by_status.get(B_CONFIRMED, 0) + by_status.get("pending", 0),
            "completed_bookings": by_status.get(B_COMPLETED, 0),
            "cancelled_bookings": by_status.get(B_CANCELLED, 0),
            "bookings_today": bookings_today,
            "estimated_revenue": round(float(revenue_total), 2),
            "estimated_revenue_today": round(float(revenue_today), 2),
            "average_occupancy_pct": t["occupancy_pct"],
            "high_demand_locations": sum(1 for r in loc_rows if r["demand_level"] in ("high", "critical")),
            "total_users": db.query(User).count(),
        },
        "locations": loc_rows,
        "generated_at": _now().isoformat(),
        "data_note": "Demo facilities. Revenue values are estimated booking amounts – no payments are processed.",
    }


@router.get("/occupancy")
def occupancy(hours: int = Query(24, ge=1, le=24 * 14), db: Session = Depends(get_db)):
    since = _now() - timedelta(hours=hours)
    rows = db.query(ParkingHistory.location_id, ParkingHistory.timestamp, ParkingHistory.total_capacity,
                    ParkingHistory.occupied_count, ParkingHistory.source).filter(ParkingHistory.timestamp >= since).all()
    df = pd.DataFrame(rows, columns=["location_id", "timestamp", "capacity", "occupied", "source"])
    names = dict(db.query(ParkingLocation.id, ParkingLocation.name).all())
    if df.empty:
        return {"series": [], "by_location": [], "hours": hours}
    df["timestamp"] = pd.to_datetime(df["timestamp"])
    freq = "1h" if hours > 6 else "15min"
    df["bucket"] = df["timestamp"].dt.floor(freq)
    # Average occupancy per location per bucket, then capacity-weighted city total.
    per = df.groupby(["bucket", "location_id"]).agg(capacity=("capacity", "mean"), occupied=("occupied", "mean")).reset_index()
    tot = per.groupby("bucket").agg(capacity=("capacity", "sum"), occupied=("occupied", "sum"))
    series = [{"timestamp": b.isoformat(), "occupancy_pct": round(r.occupied / max(r.capacity, 1) * 100, 1)} for b, r in tot.iterrows()]
    by_loc = []
    for lid, g in per.groupby("location_id"):
        by_loc.append({"location_id": int(lid), "name": names.get(lid, f"#{lid}"),
                       "points": [{"timestamp": r.bucket.isoformat(), "occupancy_pct": round(r.occupied / max(r.capacity, 1) * 100, 1)}
                                  for r in g.itertuples()]})
    return {"series": series, "by_location": by_loc, "hours": hours, "sources": df["source"].value_counts().to_dict()}


@router.get("/revenue")
def revenue(days: int = Query(30, ge=1, le=365), db: Session = Depends(get_db)):
    start = date.today() - timedelta(days=days - 1)
    rows = db.query(Booking.booking_date, Booking.status, Booking.total_price, Booking.location_id).filter(
        Booking.booking_date >= start, Booking.booking_date <= date.today() + timedelta(days=30)).all()
    names = dict(db.query(ParkingLocation.id, ParkingLocation.name).all())
    daily: dict[date, dict] = {}
    d = start
    while d <= date.today():
        daily[d] = {"date": d.isoformat(), "revenue": 0.0, "bookings": 0, "cancelled": 0}
        d += timedelta(days=1)
    by_loc: dict[int, float] = {}
    for bd, st, price, lid in rows:
        if bd in daily:
            daily[bd]["bookings"] += 1
            if st in REVENUE_STATUSES:
                daily[bd]["revenue"] = round(daily[bd]["revenue"] + price, 2)
            if st == B_CANCELLED:
                daily[bd]["cancelled"] += 1
        if st in REVENUE_STATUSES:
            by_loc[lid] = by_loc.get(lid, 0) + price
    return {
        "daily": list(daily.values()),
        "by_location": sorted(({"location_id": k, "name": names.get(k, f"#{k}"), "revenue": round(v, 2)} for k, v in by_loc.items()),
                              key=lambda r: -r["revenue"]),
        "total": round(sum(v["revenue"] for v in daily.values()), 2),
        "note": "Estimated booking amounts (demo) – no payments processed.",
    }


@router.get("/reports")
def reports(period: str = Query("daily", pattern="^(daily|monthly)$"), days: int = Query(90, ge=1, le=730),
            db: Session = Depends(get_db)):
    start = date.today() - timedelta(days=days)
    rows = db.query(Booking.booking_date, Booking.status, Booking.total_price, Booking.duration).filter(Booking.booking_date >= start).all()
    buckets: dict[str, dict] = {}
    for bd, st, price, dur in rows:
        key = bd.strftime("%Y-%m-%d" if period == "daily" else "%Y-%m")
        b = buckets.setdefault(key, {"period": key, "total": 0, "confirmed": 0, "completed": 0, "cancelled": 0,
                                     "expired": 0, "pending": 0, "revenue": 0.0, "hours": 0.0})
        b["total"] += 1
        b[st] += 1
        if st in REVENUE_STATUSES:
            b["revenue"] = round(b["revenue"] + price, 2)
            b["hours"] = round(b["hours"] + dur, 1)
    items = sorted(buckets.values(), key=lambda b: b["period"], reverse=True)
    return {"period": period, "items": items,
            "totals": {"bookings": sum(b["total"] for b in items), "revenue": round(sum(b["revenue"] for b in items), 2),
                       "cancelled": sum(b["cancelled"] for b in items)}}


@router.get("/reports/bookings.csv")
def export_bookings(date_from: date | None = None, date_to: date | None = None, status: str | None = None,
                    db: Session = Depends(get_db)):
    q = db.query(Booking)
    if date_from:
        q = q.filter(Booking.booking_date >= date_from)
    if date_to:
        q = q.filter(Booking.booking_date <= date_to)
    if status:
        q = q.filter(Booking.status.in_(status.split(",")))
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["booking_reference", "driver", "email", "facility", "slot", "vehicle_type", "date", "start", "end",
                "duration_h", "hourly_price", "estimated_total", "status", "source", "created_at"])
    for b in q.order_by(Booking.booking_date.desc(), Booking.start_time.desc()).all():
        w.writerow([b.booking_reference, b.user.full_name, b.user.email, b.location.name, b.slot.slot_number, b.vehicle_type,
                    b.booking_date, b.start_time.strftime("%H:%M"), b.end_time.strftime("%H:%M"), b.duration, b.hourly_price,
                    b.total_price, b.status, b.source, b.created_at])
    buf.seek(0)
    name = f"parksmart_bookings_{datetime.now():%Y%m%d_%H%M}.csv"
    return StreamingResponse(iter([buf.getvalue()]), media_type="text/csv",
                             headers={"Content-Disposition": f'attachment; filename="{name}"'})


@router.get("/settings")
def get_settings_view(db: Session = Depends(get_db)):
    return all_config(db)


@router.put("/settings")
def put_settings(data: SettingsUpdate, db: Session = Depends(get_db)):
    return update_config(db, data.values)
