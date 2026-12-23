"""Booking engine. The backend is the source of truth for slot availability.

Double-booking protection (three layers):
1. a process-wide lock serialises booking writes inside this API process;
2. overlap check against active bookings for the same slot & date inside the same DB transaction;
3. a conditional UPDATE (status='available' -> 'reserved') whose row count must be 1, so a concurrent
   change (e.g. a simulated vehicle entry) can never be overwritten.
On PostgreSQL the slot row is additionally locked with SELECT ... FOR UPDATE.
"""
from __future__ import annotations

import secrets
import string
import threading
from datetime import date, datetime, time, timedelta

from fastapi import HTTPException, status
from sqlalchemy import and_, or_, update
from sqlalchemy.orm import Session

from ..models import (
    ACTIVE_BOOKING_STATUSES,
    B_CANCELLED,
    B_COMPLETED,
    B_CONFIRMED,
    B_EXPIRED,
    B_PENDING,
    LOC_ACTIVE,
    ROLE_ADMIN,
    SLOT_AVAILABLE,
    SLOT_DISABLED,
    SLOT_RESERVED,
    Booking,
    ParkingEvent,
    ParkingLocation,
    ParkingSlot,
    User,
    Vehicle,
    now as _now,
)
from ..schemas import BookingCreate
from .availability_service import price_for
from .settings_service import get_config

booking_lock = threading.RLock()

MIN_DURATION_H = 0.5
MAX_DURATION_H = 12
MAX_ADVANCE_DAYS = 30
MAX_ACTIVE_PER_USER = 5
START_GRACE_MIN = 15


def _conflict(msg: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_409_CONFLICT, detail=msg)


def _hours(start: time, end: time) -> float:
    return (datetime.combine(date.min, end) - datetime.combine(date.min, start)).total_seconds() / 3600


def _reference(db: Session) -> str:
    alphabet = string.ascii_uppercase + string.digits
    while True:
        ref = f"PS{datetime.now():%y%m%d}-" + "".join(secrets.choice(alphabet) for _ in range(5))
        if not db.query(Booking.id).filter_by(booking_reference=ref).first():
            return ref


def overlapping_bookings(db: Session, slot_id: int, d: date, start: time, end: time, exclude_id: int | None = None):
    q = db.query(Booking).filter(
        Booking.slot_id == slot_id,
        Booking.booking_date == d,
        Booking.status.in_(ACTIVE_BOOKING_STATUSES),
        Booking.start_time < end,
        Booking.end_time > start,
    )
    if exclude_id:
        q = q.filter(Booking.id != exclude_id)
    return q.all()


def slot_compatible(slot_type: str, vehicle_type: str) -> bool:
    if slot_type == "bike":
        return vehicle_type == "bike"
    if slot_type == "ev":
        return vehicle_type == "ev"
    return vehicle_type in ("car", "ev")  # EVs may use regular car bays


def validate_window(loc: ParkingLocation, d: date, start: time, end: time, now: datetime) -> float:
    if end <= start:
        raise HTTPException(422, "End time must be after start time")
    duration = _hours(start, end)
    if duration < MIN_DURATION_H:
        raise HTTPException(422, "Minimum booking duration is 30 minutes")
    if duration > MAX_DURATION_H:
        raise HTTPException(422, f"Maximum booking duration is {MAX_DURATION_H} hours")
    today = now.date()
    if d < today:
        raise HTTPException(422, "Booking date cannot be in the past")
    if d > today + timedelta(days=MAX_ADVANCE_DAYS):
        raise HTTPException(422, f"Bookings can be made up to {MAX_ADVANCE_DAYS} days in advance")
    if d == today:
        if datetime.combine(d, end) <= now:
            raise HTTPException(422, "The selected time window has already ended")
        if datetime.combine(d, start) < now - timedelta(minutes=START_GRACE_MIN):
            raise HTTPException(422, "Start time is in the past – choose a current or future time")
    if start < loc.opening_time or end > loc.closing_time:
        raise HTTPException(
            422, f"{loc.name} operates {loc.opening_time:%H:%M}–{loc.closing_time:%H:%M}; choose a window within these hours"
        )
    return duration


def create_booking(
    db: Session, user: User, data: BookingCreate, *, source: str = "user", now: datetime | None = None
) -> Booking:
    now = now or _now()
    with booking_lock:
        slot = (
            db.query(ParkingSlot).filter(ParkingSlot.id == data.slot_id).with_for_update().first()
        )
        if slot is None:
            raise HTTPException(404, "Parking slot not found")
        loc = db.get(ParkingLocation, slot.location_id)
        if loc.status != LOC_ACTIVE:
            raise _conflict(f"{loc.name} is currently {loc.status} and not accepting bookings")
        if slot.status == SLOT_DISABLED:
            raise _conflict(f"Slot {slot.slot_number} is disabled")

        vehicle_type, vehicle_id = slot.vehicle_type, None
        if data.vehicle_id is not None:
            vehicle = db.get(Vehicle, data.vehicle_id)
            if vehicle is None or vehicle.user_id != user.id:
                raise HTTPException(404, "Vehicle not found in your profile")
            if not slot_compatible(slot.vehicle_type, vehicle.vehicle_type):
                raise HTTPException(422, f"Slot {slot.slot_number} is a {slot.vehicle_type.upper()} bay and does not fit a {vehicle.vehicle_type}")
            vehicle_type, vehicle_id = vehicle.vehicle_type, vehicle.id

        duration = validate_window(loc, data.booking_date, data.start_time, data.end_time, now)
        is_today = data.booking_date == now.date()
        if is_today and slot.status != SLOT_AVAILABLE:
            raise _conflict(f"Slot {slot.slot_number} is currently {slot.status}. Please choose another slot.")
        if overlapping_bookings(db, slot.id, data.booking_date, data.start_time, data.end_time):
            raise _conflict(f"Slot {slot.slot_number} already has a booking that overlaps this time window")
        active = db.query(Booking).filter(Booking.user_id == user.id, Booking.status.in_(ACTIVE_BOOKING_STATUSES)).count()
        if source == "user" and active >= MAX_ACTIVE_PER_USER:
            raise _conflict(f"You can hold at most {MAX_ACTIVE_PER_USER} active bookings")

        if is_today:
            res = db.execute(
                update(ParkingSlot)
                .where(ParkingSlot.id == slot.id, ParkingSlot.status == SLOT_AVAILABLE)
                .values(status=SLOT_RESERVED, updated_at=now)
            )
            if res.rowcount != 1:
                db.rollback()
                raise _conflict(f"Slot {slot.slot_number} was just taken. Please choose another slot.")

        hourly = price_for(loc, slot.vehicle_type)
        booking = Booking(
            booking_reference=_reference(db),
            user_id=user.id,
            location_id=loc.id,
            slot_id=slot.id,
            vehicle_id=vehicle_id,
            vehicle_type=vehicle_type,
            booking_date=data.booking_date,
            start_time=data.start_time,
            end_time=data.end_time,
            duration=round(duration, 2),
            hourly_price=hourly,
            total_price=round(duration * hourly, 2),
            status=B_CONFIRMED,
            source=source,
            created_at=now,
        )
        db.add(booking)
        db.add(ParkingEvent(location_id=loc.id, slot_id=slot.id, event_type="reservation", timestamp=now, source=source,
                            details=f"Booking for {data.booking_date} {data.start_time:%H:%M}-{data.end_time:%H:%M}"))
        db.commit()
        db.refresh(booking)
        return booking


def release_slot_if_free(db: Session, slot_id: int, now: datetime) -> bool:
    """Return a reserved slot to 'available' when no active booking still holds it today."""
    slot = db.get(ParkingSlot, slot_id)
    if slot is None or slot.status != SLOT_RESERVED:
        return False
    holder = (
        db.query(Booking.id)
        .filter(
            Booking.slot_id == slot_id,
            Booking.booking_date == now.date(),
            Booking.status.in_(ACTIVE_BOOKING_STATUSES),
            Booking.end_time > now.time(),
        )
        .first()
    )
    if holder:
        return False
    slot.status = SLOT_AVAILABLE
    slot.updated_at = now
    return True


def cancel_booking(db: Session, booking: Booking, actor: User, *, source: str = "user", now: datetime | None = None) -> Booking:
    now = now or _now()
    with booking_lock:
        if actor.role != ROLE_ADMIN and booking.user_id != actor.id:
            raise HTTPException(403, "You can only cancel your own bookings")
        if booking.status not in ACTIVE_BOOKING_STATUSES:
            raise _conflict(f"Booking is already {booking.status}")
        if datetime.combine(booking.booking_date, booking.end_time) <= now:
            raise _conflict("This booking has already ended and cannot be cancelled")
        booking.status = B_CANCELLED
        booking.cancelled_at = now
        db.flush()
        release_slot_if_free(db, booking.slot_id, now)
        db.add(ParkingEvent(location_id=booking.location_id, slot_id=booking.slot_id, event_type="cancellation",
                            timestamp=now, source=source, details=f"Booking {booking.booking_reference} cancelled"))
        db.commit()
        db.refresh(booking)
        return booking


def confirm_booking(db: Session, booking: Booking) -> Booking:
    if booking.status != B_PENDING:
        raise _conflict(f"Only pending bookings can be confirmed (current status: {booking.status})")
    booking.status = B_CONFIRMED
    db.commit()
    return booking


def run_maintenance(db: Session, now: datetime | None = None) -> dict:
    """Complete finished bookings, expire stale pending ones and hold slots for bookings that start today."""
    now = now or _now()
    today, t = now.date(), now.time()
    changed = {"completed": 0, "expired": 0, "reserved": 0}
    with booking_lock:
        expiry = get_config(db, "pending_booking_expiry_min")
        for b in db.query(Booking).filter(Booking.status == B_PENDING, Booking.created_at < now - timedelta(minutes=expiry)):
            b.status = B_EXPIRED
            changed["expired"] += 1
        finished = db.query(Booking).filter(
            Booking.status == B_CONFIRMED,
            or_(Booking.booking_date < today, and_(Booking.booking_date == today, Booking.end_time <= t)),
        )
        touched = set()
        for b in finished:
            b.status = B_COMPLETED
            touched.add(b.slot_id)
            changed["completed"] += 1
        db.flush()
        for sid in touched:
            release_slot_if_free(db, sid, now)
        # Future bookings made on earlier days start holding their slot on the booking day.
        todays = db.query(Booking).filter(
            Booking.status.in_(ACTIVE_BOOKING_STATUSES), Booking.booking_date == today, Booking.end_time > t
        )
        for b in todays:
            res = db.execute(
                update(ParkingSlot)
                .where(ParkingSlot.id == b.slot_id, ParkingSlot.status == SLOT_AVAILABLE)
                .values(status=SLOT_RESERVED, updated_at=now)
            )
            changed["reserved"] += res.rowcount
        db.commit()
    return changed


def booking_out(b: Booking) -> dict:
    vehicle_number = None
    if b.vehicle_id:
        from sqlalchemy.orm import object_session

        v = object_session(b).get(Vehicle, b.vehicle_id)
        vehicle_number = v.vehicle_number if v else None
    return {
        "id": b.id,
        "booking_reference": b.booking_reference,
        "user_id": b.user_id,
        "driver_name": b.user.full_name,
        "driver_email": b.user.email,
        "location_id": b.location_id,
        "location_name": b.location.name,
        "location_address": b.location.address,
        "latitude": b.location.latitude,
        "longitude": b.location.longitude,
        "slot_id": b.slot_id,
        "slot_number": b.slot.slot_number,
        "vehicle_type": b.vehicle_type,
        "vehicle_number": vehicle_number,
        "booking_date": b.booking_date,
        "start_time": b.start_time,
        "end_time": b.end_time,
        "duration": b.duration,
        "hourly_price": b.hourly_price,
        "total_price": b.total_price,
        "status": b.status,
        "source": b.source,
        "created_at": b.created_at,
        "cancelled_at": b.cancelled_at,
    }
