"""Records live occupancy snapshots into ParkingHistory (source='live') so history keeps growing."""
from __future__ import annotations

from datetime import datetime, timedelta

from sqlalchemy import func
from sqlalchemy.orm import Session

from ..models import ParkingEvent, ParkingHistory, ParkingLocation, now as _now
from .availability_service import availability_map

_last_snapshot: dict[int, datetime] = {}


def record_snapshots(db: Session, location_ids: list[int] | None = None, min_interval_s: int = 60,
                     source: str = "live", at: datetime | None = None) -> int:
    now = at or _now()
    q = db.query(ParkingLocation.id)
    if location_ids is not None:
        q = q.filter(ParkingLocation.id.in_(location_ids))
    ids = [i for (i,) in q.all()]
    ids = [i for i in ids if (now - _last_snapshot.get(i, datetime.min)).total_seconds() >= min_interval_s]
    if not ids:
        return 0
    avail = availability_map(db, ids)
    written = 0
    for loc_id in ids:
        av = avail[loc_id]
        last = (
            db.query(func.max(ParkingHistory.timestamp)).filter(ParkingHistory.location_id == loc_id).scalar()
        ) or now - timedelta(minutes=15)
        last = max(last, now - timedelta(minutes=60))
        flows = dict(
            db.query(ParkingEvent.event_type, func.count())
            .filter(ParkingEvent.location_id == loc_id, ParkingEvent.timestamp > last, ParkingEvent.timestamp <= now)
            .group_by(ParkingEvent.event_type)
            .all()
        )
        usable = av["total"] - av["disabled"]
        occupied = av["occupied"] + av["reserved"]
        db.add(
            ParkingHistory(
                location_id=loc_id,
                timestamp=now,
                total_capacity=usable,
                occupied_count=occupied,
                available_count=usable - occupied,
                arrivals=flows.get("vehicle_entry", 0) + flows.get("reservation", 0),
                departures=flows.get("vehicle_exit", 0) + flows.get("cancellation", 0),
                source=source,
            )
        )
        _last_snapshot[loc_id] = now
        written += 1
    db.commit()
    return written


def reset_snapshot_clock() -> None:
    _last_snapshot.clear()
