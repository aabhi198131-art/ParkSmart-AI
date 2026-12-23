"""Software-only parking event simulation engine (NOT a hardware/sensor simulation).

Generates deterministic (seeded) demonstration events – vehicle entries/exits, reservations, cancellations,
demand changes and facility outages – and applies each one to the database through the same rules as the
rest of the application. Every event is stored in ParkingEvents with source='simulation'.
"""
from __future__ import annotations

import logging
import random
import threading
from collections import deque
from datetime import datetime, timedelta

from fastapi import HTTPException
from sqlalchemy import update
from sqlalchemy.orm import Session

from ..ai.features import ProfileLookup
from ..ai.prediction import predictor
from ..database import SessionLocal
from ..demo_data import SIMULATION_USER_EMAIL
from ..models import (
    ACTIVE_BOOKING_STATUSES,
    LOC_ACTIVE,
    LOC_MAINTENANCE,
    SLOT_AVAILABLE,
    SLOT_OCCUPIED,
    Booking,
    ParkingEvent,
    ParkingLocation,
    ParkingSlot,
    User,
    now as _now,
)
from ..schemas import BookingCreate
from ..services import booking_service
from ..services.availability_service import availability_map
from ..services.snapshot_service import record_snapshots

log = logging.getLogger("parksmart.simulation")
BASE_TICK_SECONDS = 3.0


class SimulationEngine:
    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._thread: threading.Thread | None = None
        self._stop = threading.Event()
        self._wake = threading.Event()
        self.status = "stopped"
        self.speed = 1.0
        self.scenario = "normal"
        self.seed = 42
        self.target_location_id: int | None = None
        self.tick_count = 0
        self.events_generated = 0
        self.started_at: datetime | None = None
        self.last_error: str | None = None
        self.rng = random.Random(self.seed)
        self.recent: deque = deque(maxlen=60)

    # ------------------------------------------------------------------ control
    def start(self, speed: float = 1.0, scenario: str = "normal", seed: int | None = None,
              target_location_id: int | None = None, run_thread: bool = True) -> dict:
        with self._lock:
            self.speed, self.scenario = speed, scenario
            self.target_location_id = target_location_id
            if seed is not None or self.status == "stopped":
                self.seed = seed if seed is not None else self.seed
                self.rng = random.Random(self.seed)
                self.tick_count = 0
                self.events_generated = 0
            self.status = "running"
            self.started_at = self.started_at or _now()
            if run_thread and (self._thread is None or not self._thread.is_alive()):
                self._stop.clear()
                self._thread = threading.Thread(target=self._loop, name="parksmart-simulation", daemon=True)
                self._thread.start()
            self._wake.set()
            return self.state()

    def pause(self) -> dict:
        with self._lock:
            if self.status == "running":
                self.status = "paused"
            return self.state()

    def resume(self) -> dict:
        with self._lock:
            if self.status == "paused":
                self.status = "running"
                self._wake.set()
            elif self.status == "stopped":
                return self.start(self.speed, self.scenario)
            return self.state()

    def set_speed(self, speed: float) -> dict:
        with self._lock:
            self.speed = max(0.25, min(speed, 10.0))
            self._wake.set()
            return self.state()

    def stop(self) -> None:
        with self._lock:
            self.status = "stopped"
            self.started_at = None
            self._stop.set()
            self._wake.set()

    def state(self) -> dict:
        return {
            "status": self.status,
            "speed": self.speed,
            "scenario": self.scenario,
            "seed": self.seed,
            "target_location_id": self.target_location_id,
            "tick_count": self.tick_count,
            "events_generated": self.events_generated,
            "tick_interval_seconds": round(BASE_TICK_SECONDS / self.speed, 2),
            "started_at": self.started_at.isoformat() if self.started_at else None,
            "last_error": self.last_error,
            "note": "Software-generated demonstration events – not sensor readings.",
        }

    def _loop(self) -> None:
        while not self._stop.is_set():
            self._wake.clear()
            if self.status == "running":
                db = SessionLocal()
                try:
                    self.tick(db)
                    self.last_error = None
                except Exception as exc:  # keep the engine alive on transient errors (e.g. locked DB)
                    db.rollback()
                    self.last_error = str(exc)
                    log.exception("Simulation tick failed")
                finally:
                    db.close()
            self._wake.wait(BASE_TICK_SECONDS / max(self.speed, 0.25))

    # ------------------------------------------------------------------ automatic ticks
    def tick(self, db: Session) -> list[dict]:
        with self._lock:
            rng = self.rng
            locs = db.query(ParkingLocation).filter(ParkingLocation.status == LOC_ACTIVE).order_by(ParkingLocation.id).all()
            if not locs:
                return []
            avail = availability_map(db, [l.id for l in locs])
            now = _now()
            produced: list[dict] = []
            for _ in range(rng.randint(1, 3)):
                if self.scenario == "event_surge" and self.target_location_id and rng.random() < 0.7:
                    loc = next((l for l in locs if l.id == self.target_location_id), locs[0])
                else:
                    loc = rng.choices(locs, weights=[max(l.total_capacity, 1) for l in locs])[0]
                av = avail[loc.id]
                usable = max(av["total"] - av["disabled"], 1)
                rate = (av["occupied"] + av["reserved"]) / usable
                target = ProfileLookup(predictor.profile(), loc.id, loc.category).rate(now)
                if self.scenario == "rush_hour":
                    p_entry = 0.8
                elif self.scenario == "evening_exodus":
                    p_entry = 0.2
                elif self.scenario == "event_surge" and loc.id == self.target_location_id:
                    p_entry = 0.85
                else:
                    p_entry = 0.75 if rate < target - 0.03 else 0.25 if rate > target + 0.03 else 0.5
                r = rng.random()
                if r < 0.06:
                    produced += self.apply_event(db, "reservation", loc.id, commit_snapshot=False)
                elif r < 0.10:
                    produced += self.apply_event(db, "cancellation", None, commit_snapshot=False)
                elif rng.random() < p_entry:
                    produced += self.apply_event(db, "vehicle_entry", loc.id, commit_snapshot=False)
                else:
                    produced += self.apply_event(db, "vehicle_exit", loc.id, commit_snapshot=False)
                avail = availability_map(db, [l.id for l in locs])
            self.tick_count += 1
            record_snapshots(db, sorted({e["location_id"] for e in produced}), min_interval_s=60)
            return produced

    # ------------------------------------------------------------------ individual events
    def _record(self, db: Session, loc: ParkingLocation, slot: ParkingSlot | None, event_type: str, details: str,
                source: str = "simulation", persist: bool = True) -> dict:
        ts = _now()
        if persist:
            db.add(ParkingEvent(location_id=loc.id, slot_id=slot.id if slot else None, event_type=event_type,
                                timestamp=ts, source=source, details=details))
        item = {"timestamp": ts.isoformat(), "event_type": event_type, "location_id": loc.id,
                "location_name": loc.name, "slot_number": slot.slot_number if slot else None, "details": details,
                "source": source}
        self.recent.appendleft(item)
        self.events_generated += 1
        return item

    def _flip(self, db: Session, loc: ParkingLocation, from_status: str, to_status: str, count: int) -> list[ParkingSlot]:
        slots = (
            db.query(ParkingSlot)
            .filter(ParkingSlot.location_id == loc.id, ParkingSlot.status == from_status)
            .order_by(ParkingSlot.id)
            .all()
        )
        chosen = self.rng.sample(slots, min(count, len(slots)))
        flipped = []
        for s in chosen:
            res = db.execute(
                update(ParkingSlot).where(ParkingSlot.id == s.id, ParkingSlot.status == from_status)
                .values(status=to_status, updated_at=_now())
            )
            if res.rowcount == 1:
                flipped.append(s)
        return flipped

    def apply_event(self, db: Session, event_type: str, location_id: int | None, count: int = 1,
                    percent: float | None = None, commit_snapshot: bool = True, source: str = "simulation") -> list[dict]:
        with self._lock, booking_service.booking_lock:
            loc = db.get(ParkingLocation, location_id) if location_id else None
            if location_id and loc is None:
                raise HTTPException(404, "Parking location not found")
            needs_loc = event_type not in ("cancellation",)
            if needs_loc and loc is None:
                active = db.query(ParkingLocation).filter(ParkingLocation.status == LOC_ACTIVE).order_by(ParkingLocation.id).all()
                if not active:
                    raise HTTPException(409, "No active parking locations")
                loc = self.rng.choice(active)
            out: list[dict] = []

            if event_type in ("vehicle_entry", "demand_increase"):
                if loc.status != LOC_ACTIVE:
                    raise HTTPException(409, f"{loc.name} is {loc.status}")
                n = count
                if event_type == "demand_increase":
                    free = db.query(ParkingSlot).filter_by(location_id=loc.id, status=SLOT_AVAILABLE).count()
                    n = max(1, round(free * (percent or 50) / 100))
                for s in self._flip(db, loc, SLOT_AVAILABLE, SLOT_OCCUPIED, n):
                    out.append(self._record(db, loc, s, "vehicle_entry",
                                            "Simulated vehicle entry" + (" (demand increase)" if event_type == "demand_increase" else ""), source))
                if event_type == "demand_increase":
                    out.append(self._record(db, loc, None, "demand_increase", f"Demand increased – {len(out)} vehicles entered", source))
            elif event_type in ("vehicle_exit", "demand_decrease"):
                n = count
                if event_type == "demand_decrease":
                    occ = db.query(ParkingSlot).filter_by(location_id=loc.id, status=SLOT_OCCUPIED).count()
                    n = max(1, round(occ * (percent or 40) / 100))
                for s in self._flip(db, loc, SLOT_OCCUPIED, SLOT_AVAILABLE, n):
                    out.append(self._record(db, loc, s, "vehicle_exit",
                                            "Simulated vehicle exit" + (" (demand decrease)" if event_type == "demand_decrease" else ""), source))
                if event_type == "demand_decrease":
                    out.append(self._record(db, loc, None, "demand_decrease", f"Demand decreased – {len(out)} vehicles left", source))
            elif event_type == "reservation":
                out += self._simulated_reservations(db, loc, count, source)
            elif event_type == "cancellation":
                out += self._simulated_cancellations(db, loc, count, source)
            elif event_type == "facility_unavailable":
                loc.status = LOC_MAINTENANCE
                out.append(self._record(db, loc, None, "facility_unavailable", "Facility temporarily unavailable (simulated)", source))
            elif event_type == "facility_available":
                loc.status = LOC_ACTIVE
                out.append(self._record(db, loc, None, "facility_available", "Facility back in service (simulated)", source))
            else:
                raise HTTPException(422, f"Unknown event type {event_type}")
            db.commit()
            if commit_snapshot and out:
                record_snapshots(db, sorted({e["location_id"] for e in out}), min_interval_s=0)
            return out

    def _sim_user(self, db: Session) -> User:
        user = db.query(User).filter_by(email=SIMULATION_USER_EMAIL).first()
        if user is None:
            raise HTTPException(409, "Simulation user missing – reset demo data")
        return user

    def _simulated_reservations(self, db: Session, loc: ParkingLocation, count: int, source: str) -> list[dict]:
        out = []
        user = self._sim_user(db)
        now = _now()
        start = (now + timedelta(minutes=5)).replace(second=0)
        start = start.replace(minute=start.minute - start.minute % 5)
        end = start + timedelta(hours=self.rng.choice([1, 1.5, 2]))
        if end.date() != start.date() or end.time() > loc.closing_time or start.time() < loc.opening_time:
            return out
        free = db.query(ParkingSlot).filter_by(location_id=loc.id, status=SLOT_AVAILABLE).order_by(ParkingSlot.id).all()
        for s in self.rng.sample(free, min(count, len(free))):
            try:
                b = booking_service.create_booking(
                    db, user, BookingCreate(slot_id=s.id, booking_date=start.date(), start_time=start.time(), end_time=end.time()),
                    source=source, now=now,
                )
                out.append(self._record(db, loc, s, "reservation", f"Simulated driver reserved slot ({b.booking_reference})", source, persist=False))
            except HTTPException:
                continue
        return out

    def _simulated_cancellations(self, db: Session, loc: ParkingLocation | None, count: int, source: str) -> list[dict]:
        out = []
        q = db.query(Booking).filter(Booking.source == "simulation", Booking.status.in_(ACTIVE_BOOKING_STATUSES))
        if loc is not None:
            q = q.filter(Booking.location_id == loc.id)
        candidates = q.order_by(Booking.id).all()
        user = self._sim_user(db)
        for b in self.rng.sample(candidates, min(count, len(candidates))):
            try:
                booking_service.cancel_booking(db, b, user, source=source)
                out.append(self._record(db, b.location, b.slot, "cancellation", f"Simulated cancellation ({b.booking_reference})", source, persist=False))
            except HTTPException:
                continue
        return out

    def recent_events(self, db: Session, limit: int = 40) -> list[dict]:
        rows = (
            db.query(ParkingEvent)
            .filter(ParkingEvent.source.in_(["simulation", "admin"]))
            .order_by(ParkingEvent.timestamp.desc(), ParkingEvent.id.desc())
            .limit(limit)
            .all()
        )
        names = dict(db.query(ParkingLocation.id, ParkingLocation.name).all())
        slots = dict(db.query(ParkingSlot.id, ParkingSlot.slot_number).filter(
            ParkingSlot.id.in_([r.slot_id for r in rows if r.slot_id])).all())
        return [
            {"id": r.id, "timestamp": r.timestamp.isoformat(), "event_type": r.event_type, "location_id": r.location_id,
             "location_name": names.get(r.location_id), "slot_number": slots.get(r.slot_id), "details": r.details,
             "source": r.source}
            for r in rows
        ]


engine = SimulationEngine()
