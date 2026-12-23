"""Idempotent demo-data seeding and deterministic reset.

Seeding is skipped when parking locations already exist, so restarting the app never duplicates records.
"""
from __future__ import annotations

import json
import logging
import random
from datetime import date, datetime, time, timedelta

from sqlalchemy import insert
from sqlalchemy.orm import Session

from .ai.dataset_generator import generate_dataset
from .config import get_settings
from .database import Base
from .demo_data import DEMO_ADMIN, DEMO_CITY, DEMO_DRIVER, DEMO_EXTRA_DRIVERS, DEMO_FACILITIES
from .models import (
    B_CANCELLED,
    B_COMPLETED,
    B_CONFIRMED,
    ROLE_ADMIN,
    SLOT_OCCUPIED,
    SLOT_RESERVED,
    Booking,
    ParkingEvent,
    ParkingHistory,
    ParkingLocation,
    ParkingSlot,
    SystemConfiguration,
    User,
    Vehicle,
    now as _now,
)
from .security import hash_password
from .services.parking_service import add_slots
from .services.settings_service import DEFAULTS, invalidate_cache
from .services.snapshot_service import reset_snapshot_clock

log = logging.getLogger("parksmart.seed")


def _user(db: Session, data: dict, role: str = "driver") -> User:
    u = User(full_name=data["full_name"], email=data["email"], phone=data.get("phone"),
             password_hash=hash_password(data["password"]), role=role, is_demo=True)
    db.add(u)
    return u


def _fits(loc: ParkingLocation, start: time, end: time) -> bool:
    return loc.opening_time <= start and end <= loc.closing_time and end > start


def seed_demo(db: Session, *, seed: int | None = None, days: int | None = None, at: datetime | None = None) -> bool:
    if db.query(ParkingLocation.id).first():
        return False
    settings = get_settings()
    seed = settings.demo_random_seed if seed is None else seed
    days = settings.history_days if days is None else days
    rng = random.Random(seed)
    now = at or _now()
    log.info("Seeding demonstration data (seed=%s, %s days of synthetic history)…", seed, days)

    # ---- users & vehicles ---------------------------------------------------------------------
    _user(db, DEMO_ADMIN, ROLE_ADMIN)
    driver = _user(db, DEMO_DRIVER)
    extras = [_user(db, d) for d in DEMO_EXTRA_DRIVERS]
    db.flush()
    db.add_all([
        Vehicle(user_id=driver.id, vehicle_type="car", vehicle_number="KA 01 AB 1234", nickname="Family car"),
        Vehicle(user_id=driver.id, vehicle_type="bike", vehicle_number="KA 05 XY 9876", nickname="Scooter"),
        Vehicle(user_id=extras[0].id, vehicle_type="ev", vehicle_number="KA 03 EV 4321", nickname="EV"),
        Vehicle(user_id=extras[1].id, vehicle_type="car", vehicle_number="KA 51 MN 2468"),
    ])

    # ---- facilities & slots ----------------------------------------------------------------------
    locs: list[ParkingLocation] = []
    for f in DEMO_FACILITIES:
        loc = ParkingLocation(
            name=f["name"], address=f["address"], city=DEMO_CITY["name"], latitude=f["latitude"], longitude=f["longitude"],
            hourly_price=f["hourly_price"], bike_hourly_price=f["bike_hourly_price"], opening_time=f["opening_time"],
            closing_time=f["closing_time"], ev_charging=f["ev"] > 0, ev_charger_status="operational" if f["ev"] else "none",
            status="active", category=f["category"], is_demo=True, total_capacity=0, vehicle_types="",
        )
        db.add(loc)
        for vtype in ("car", "bike", "ev"):
            if f[vtype]:
                add_slots(db, loc, vtype, f[vtype])
        locs.append(loc)
    db.flush()

    # ---- synthetic history (bulk insert) -----------------------------------------------------------
    facs = [{"id": l.id, "capacity": l.total_capacity, "category": l.category, "scale": f["scale"]}
            for l, f in zip(locs, DEMO_FACILITIES)]
    hist = generate_dataset(facs, end=now, days=days, seed=seed)
    records = hist.assign(timestamp=hist["timestamp"].dt.to_pydatetime()).to_dict("records")
    db.execute(insert(ParkingHistory), records)

    # ---- current occupancy = last synthetic snapshot -------------------------------------------
    last = hist.sort_values("timestamp").groupby("location_id").tail(1).set_index("location_id")
    for loc in locs:
        occupied = int(last.loc[loc.id, "occupied_count"])
        for s in rng.sample(list(loc.slots), occupied):
            s.status = SLOT_OCCUPIED
    # seed events from the most recent hour of synthetic flows (labelled source='seed')
    recent = hist[hist["timestamp"] > now - timedelta(minutes=60)]
    for _, r in recent.iterrows():
        for _ in range(int(r["arrivals"])):
            db.add(ParkingEvent(location_id=int(r["location_id"]), event_type="vehicle_entry",
                                timestamp=r["timestamp"].to_pydatetime() - timedelta(minutes=rng.randint(1, 14)),
                                source="seed", details="Synthetic demo flow"))
        for _ in range(int(r["departures"])):
            db.add(ParkingEvent(location_id=int(r["location_id"]), event_type="vehicle_exit",
                                timestamp=r["timestamp"].to_pydatetime() - timedelta(minutes=rng.randint(1, 14)),
                                source="seed", details="Synthetic demo flow"))

    # ---- sample bookings: 30 days of past bookings + a few upcoming ones -------------------------
    users = [driver, extras[0], extras[1]]
    taken: dict[tuple[int, date], list[tuple[time, time]]] = {}
    ref_i = 0
    today = now.date()
    for day_offset in range(30, 0, -1):
        d = today - timedelta(days=day_offset)
        for _ in range(rng.randint(3, 8)):
            loc = rng.choice(locs)
            slot = rng.choice(loc.slots)
            start_h = rng.randint(max(loc.opening_time.hour, 7), 19)
            dur = rng.choice([1, 1.5, 2, 2, 3, 4])
            st = time(start_h, rng.choice([0, 30]))
            end_dt = datetime.combine(d, st) + timedelta(hours=dur)
            if end_dt.date() != d or not _fits(loc, st, end_dt.time()):
                continue
            if any(a < end_dt.time() and b > st for a, b in taken.get((slot.id, d), [])):
                continue
            taken.setdefault((slot.id, d), []).append((st, end_dt.time()))
            price = loc.bike_hourly_price if slot.vehicle_type == "bike" else loc.hourly_price
            status = B_CANCELLED if rng.random() < 0.08 else B_COMPLETED
            user = rng.choice(users)
            ref_i += 1
            db.add(Booking(
                booking_reference=f"PS{d:%y%m%d}-S{ref_i:04d}", user_id=user.id, location_id=loc.id,
                slot_id=slot.id, vehicle_type=slot.vehicle_type, booking_date=d, start_time=st, end_time=end_dt.time(),
                duration=dur, hourly_price=price, total_price=round(dur * price, 2), status=status, source="seed",
                created_at=datetime.combine(d, st) - timedelta(hours=rng.randint(1, 30)),
                cancelled_at=datetime.combine(d, st) - timedelta(minutes=30) if status == B_CANCELLED else None,
            ))
    # upcoming bookings (tomorrow) for the demo driver and another user
    tomorrow = today + timedelta(days=1)
    for user, loc_idx, st, en in ((driver, 0, time(10, 0), time(13, 0)), (extras[1], 1, time(18, 0), time(20, 0))):
        loc = locs[loc_idx]
        slot = next(s for s in loc.slots if s.vehicle_type == "car")
        dur = (datetime.combine(tomorrow, en) - datetime.combine(tomorrow, st)).seconds / 3600
        db.add(Booking(
            booking_reference=f"PS{tomorrow:%y%m%d}-U{user.id:04d}", user_id=user.id, location_id=loc.id,
            slot_id=slot.id, vehicle_type="car", booking_date=tomorrow, start_time=st, end_time=en, duration=dur,
            hourly_price=loc.hourly_price, total_price=round(dur * loc.hourly_price, 2), status=B_CONFIRMED,
            source="seed", created_at=now - timedelta(hours=3),
        ))
    # one booking active right now (if City Centre is open long enough) -> its slot shows as reserved
    cc = locs[0]
    st = (now - timedelta(minutes=20)).time().replace(second=0, microsecond=0)
    en_dt = now + timedelta(hours=2)
    if en_dt.date() == today and _fits(cc, st, en_dt.time().replace(second=0, microsecond=0)):
        free = [s for s in cc.slots if s.status == "available" and s.vehicle_type == "car"]
        if free:
            slot = free[0]
            slot.status = SLOT_RESERVED
            en = en_dt.time().replace(second=0, microsecond=0)
            dur = round((datetime.combine(today, en) - datetime.combine(today, st)).seconds / 3600, 2)
            db.add(Booking(
                booking_reference=f"PS{today:%y%m%d}-A0001", user_id=extras[0].id,
                location_id=cc.id, slot_id=slot.id, vehicle_type="car", booking_date=today, start_time=st, end_time=en,
                duration=dur, hourly_price=cc.hourly_price, total_price=round(dur * cc.hourly_price, 2),
                status=B_CONFIRMED, source="seed", created_at=now - timedelta(minutes=40),
            ))

    for key, value in DEFAULTS.items():
        db.add(SystemConfiguration(configuration_key=key, configuration_value=json.dumps(value)))
    db.commit()
    invalidate_cache()
    log.info("Seeded %d facilities, %d slots, %d history rows.", len(locs), sum(l.total_capacity for l in locs), len(records))
    return True


def reset_demo(bind, db_factory) -> None:
    """Drop and recreate all tables, then reseed deterministic demo data."""
    from . import models  # noqa: F401

    Base.metadata.drop_all(bind=bind)
    Base.metadata.create_all(bind=bind)
    invalidate_cache()
    reset_snapshot_clock()
    db = db_factory()
    try:
        seed_demo(db)
    finally:
        db.close()
