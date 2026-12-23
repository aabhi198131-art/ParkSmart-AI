"""Facility and slot management rules."""
from __future__ import annotations

from datetime import date, datetime, time

from fastapi import HTTPException
from sqlalchemy.orm import Session

from ..models import (
    ACTIVE_BOOKING_STATUSES,
    ROLE_ADMIN,
    SLOT_AVAILABLE,
    SLOT_DISABLED,
    SLOT_OCCUPIED,
    SLOT_RESERVED,
    Booking,
    ParkingEvent,
    ParkingLocation,
    ParkingSlot,
    User,
    now as _now,
)
from ..schemas import LocationCreate, LocationUpdate

PREFIX = {"car": "C", "bike": "B", "ev": "E"}


def _next_numbers(loc: ParkingLocation, vehicle_type: str, count: int, prefix: str | None = None) -> list[str]:
    p = (prefix or PREFIX[vehicle_type]).upper()
    existing = {s.slot_number for s in loc.slots}
    out, i = [], 1
    while len(out) < count:
        num = f"{p}-{i:02d}"
        if num not in existing:
            out.append(num)
        i += 1
    return out


def recalc_location(loc: ParkingLocation) -> None:
    loc.total_capacity = len(loc.slots)
    types = sorted({s.vehicle_type for s in loc.slots}, key=lambda t: ("car", "bike", "ev").index(t))
    loc.vehicle_types = ",".join(types)


def add_slots(db: Session, loc: ParkingLocation, vehicle_type: str, count: int, prefix: str | None = None) -> list[ParkingSlot]:
    if vehicle_type == "ev" and not loc.ev_charging:
        raise HTTPException(422, "Enable EV charging for this facility before adding EV slots")
    created = []
    for num in _next_numbers(loc, vehicle_type, count, prefix):
        s = ParkingSlot(slot_number=num, vehicle_type=vehicle_type, status=SLOT_AVAILABLE)
        loc.slots.append(s)
        created.append(s)
    recalc_location(loc)
    return created


def create_location(db: Session, data: LocationCreate) -> ParkingLocation:
    if db.query(ParkingLocation.id).filter(ParkingLocation.name == data.name.strip()).first():
        raise HTTPException(409, f"A facility named '{data.name}' already exists")
    fields = data.model_dump(exclude={"car_slots", "bike_slots", "ev_slots"})
    fields["name"] = fields["name"].strip()
    loc = ParkingLocation(**fields, total_capacity=0, vehicle_types="")
    db.add(loc)
    for vtype, n in (("car", data.car_slots), ("bike", data.bike_slots), ("ev", data.ev_slots)):
        if n:
            add_slots(db, loc, vtype, n)
    db.commit()
    db.refresh(loc)
    return loc


def _removable_slots(db: Session, loc: ParkingLocation) -> list[ParkingSlot]:
    today = date.today()
    held = {
        sid
        for (sid,) in db.query(Booking.slot_id).filter(
            Booking.location_id == loc.id, Booking.status.in_(ACTIVE_BOOKING_STATUSES), Booking.booking_date >= today
        )
    }
    free = [s for s in loc.slots if s.status in (SLOT_AVAILABLE, SLOT_DISABLED) and s.id not in held]
    # remove car bays first (then bike, then EV), highest numbers first
    order = {"car": 0, "bike": 1, "ev": 2}
    by_number_desc = sorted(free, key=lambda s: s.slot_number, reverse=True)
    return sorted(by_number_desc, key=lambda s: order[s.vehicle_type])  # stable sort keeps number order


def update_location(db: Session, loc: ParkingLocation, data: LocationUpdate) -> ParkingLocation:
    values = data.model_dump(exclude_unset=True)
    new_cap = values.pop("total_capacity", None)
    if "name" in values and values["name"].strip() != loc.name:
        if db.query(ParkingLocation.id).filter(ParkingLocation.name == values["name"].strip()).first():
            raise HTTPException(409, f"A facility named '{values['name']}' already exists")
        values["name"] = values["name"].strip()
    opening = values.get("opening_time", loc.opening_time)
    closing = values.get("closing_time", loc.closing_time)
    if closing <= opening:
        raise HTTPException(422, "Closing time must be after opening time")
    if values.get("ev_charging") is False:
        if any(s.vehicle_type == "ev" for s in loc.slots):
            raise HTTPException(422, "Remove or convert EV slots before disabling EV charging")
        values["ev_charger_status"] = "none"
    elif values.get("ev_charging") is True and values.get("ev_charger_status", loc.ev_charger_status) == "none":
        values["ev_charger_status"] = "operational"
    for k, v in values.items():
        setattr(loc, k, v)

    if new_cap is not None and new_cap != len(loc.slots):
        current = len(loc.slots)
        if new_cap > current:
            add_slots(db, loc, "car", new_cap - current)
        else:
            in_use = sum(1 for s in loc.slots if s.status in (SLOT_OCCUPIED, SLOT_RESERVED))
            if new_cap < in_use:
                raise HTTPException(
                    409, f"Capacity cannot be lower than the {in_use} spaces currently occupied or reserved"
                )
            removable = _removable_slots(db, loc)
            need = current - new_cap
            if len(removable) < need:
                raise HTTPException(
                    409, f"Only {len(removable)} slot(s) are free of vehicles and bookings; cannot reduce capacity to {new_cap}"
                )
            for s in removable[:need]:
                loc.slots.remove(s)
                db.delete(s)
            recalc_location(loc)
    db.commit()
    db.refresh(loc)
    return loc


def delete_location(db: Session, loc: ParkingLocation, force: bool = False) -> None:
    active = (
        db.query(Booking)
        .filter(Booking.location_id == loc.id, Booking.status.in_(ACTIVE_BOOKING_STATUSES), Booking.booking_date >= date.today())
        .count()
    )
    if active and not force:
        raise HTTPException(409, f"{loc.name} has {active} active booking(s). Cancel them first or delete with force=true.")
    db.delete(loc)
    db.commit()


def update_slot(db: Session, slot: ParkingSlot, status: str | None, vehicle_type: str | None, actor: User) -> ParkingSlot:
    now = _now()
    loc = slot.location
    if vehicle_type and vehicle_type != slot.vehicle_type:
        if slot.status in (SLOT_OCCUPIED, SLOT_RESERVED):
            raise HTTPException(409, "Cannot change the vehicle category of an occupied or reserved slot")
        if vehicle_type == "ev" and not loc.ev_charging:
            raise HTTPException(422, "Enable EV charging for this facility before creating EV slots")
        slot.vehicle_type = vehicle_type
    if status and status != slot.status:
        active_today = (
            db.query(Booking)
            .filter(
                Booking.slot_id == slot.id,
                Booking.status.in_(ACTIVE_BOOKING_STATUSES),
                Booking.booking_date == now.date(),
                Booking.end_time > now.time(),
            )
            .first()
        )
        if status == SLOT_RESERVED and not active_today:
            raise HTTPException(422, "Slots become 'reserved' through bookings; create a booking instead")
        if status in (SLOT_AVAILABLE, SLOT_DISABLED) and slot.status == SLOT_RESERVED and active_today:
            raise HTTPException(
                409, f"Slot is held by booking {active_today.booking_reference}; cancel the booking first"
            )
        if status == SLOT_DISABLED and slot.status == SLOT_OCCUPIED:
            raise HTTPException(409, "Slot is occupied; mark it available (vehicle exit) before disabling")
        event = {SLOT_OCCUPIED: "vehicle_entry", SLOT_AVAILABLE: "vehicle_exit" if slot.status == SLOT_OCCUPIED else "slot_enabled",
                 SLOT_DISABLED: "slot_disabled", SLOT_RESERVED: "reservation"}[status]
        db.add(ParkingEvent(location_id=slot.location_id, slot_id=slot.id, event_type=event, timestamp=now,
                            source="admin", details=f"{slot.status} -> {status} by {actor.email}"))
        slot.status = status
        slot.updated_at = now
    recalc_location(loc)
    db.commit()
    db.refresh(slot)
    return slot


def slots_view(
    db: Session,
    loc: ParkingLocation,
    viewer: User | None,
    d: date | None = None,
    start: time | None = None,
    end: time | None = None,
) -> list[dict]:
    now = _now()
    d = d or now.date()
    window = start is not None and end is not None and end > start
    bookings = (
        db.query(Booking)
        .filter(Booking.location_id == loc.id, Booking.booking_date == d, Booking.status.in_(ACTIVE_BOOKING_STATUSES))
        .all()
    )
    by_slot: dict[int, list[Booking]] = {}
    for b in bookings:
        by_slot.setdefault(b.slot_id, []).append(b)
    is_admin = viewer is not None and viewer.role == ROLE_ADMIN
    out = []
    for s in loc.slots:
        bookable, reason = True, None
        if loc.status != "active":
            bookable, reason = False, f"Facility is {loc.status}"
        elif s.status == SLOT_DISABLED:
            bookable, reason = False, "Slot disabled"
        elif d == now.date() and s.status != SLOT_AVAILABLE:
            bookable, reason = False, f"Currently {s.status}"
        if bookable and window:
            if any(b.start_time < end and b.end_time > start for b in by_slot.get(s.id, [])):
                bookable, reason = False, "Already booked for this time window"
        info = None
        current = [b for b in by_slot.get(s.id, []) if d != now.date() or b.end_time > now.time()]
        if current:
            b = sorted(current, key=lambda b: b.start_time)[0]
            if is_admin or (viewer is not None and b.user_id == viewer.id):
                info = {
                    "booking_reference": b.booking_reference,
                    "start_time": b.start_time,
                    "end_time": b.end_time,
                    "booking_date": b.booking_date,
                    "driver_name": b.user.full_name if is_admin else "You",
                }
        out.append(
            {
                "id": s.id,
                "location_id": loc.id,
                "location_name": loc.name,
                "slot_number": s.slot_number,
                "vehicle_type": s.vehicle_type,
                "status": s.status,
                "bookable": bookable,
                "unavailable_reason": reason,
                "booking": info,
            }
        )
    return out


def slot_history(db: Session, slot: ParkingSlot, limit: int = 50) -> list[dict]:
    events = (
        db.query(ParkingEvent)
        .filter(ParkingEvent.slot_id == slot.id)
        .order_by(ParkingEvent.timestamp.desc(), ParkingEvent.id.desc())
        .limit(limit)
        .all()
    )
    return [
        {"id": e.id, "event_type": e.event_type, "timestamp": e.timestamp, "source": e.source, "details": e.details}
        for e in events
    ]


def as_datetime(d: date, t: time) -> datetime:
    return datetime.combine(d, t)
