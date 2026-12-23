from __future__ import annotations

from datetime import date, time

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import ParkingLocation, ParkingSlot, User
from ..schemas import SlotCreate, SlotOut, SlotUpdate
from ..security import get_optional_user, require_admin
from ..services import parking_service

router = APIRouter(prefix="/api/parking", tags=["Parking slots"])


@router.get("/locations/{location_id}/slots", response_model=list[SlotOut])
def list_slots(
    location_id: int,
    booking_date: date | None = None,
    start_time: time | None = None,
    end_time: time | None = None,
    vehicle_type: str | None = Query(None, pattern="^(car|bike|ev)$"),
    status: str | None = Query(None, pattern="^(available|occupied|reserved|disabled)$"),
    db: Session = Depends(get_db),
    viewer: User | None = Depends(get_optional_user),
):
    loc = db.get(ParkingLocation, location_id)
    if loc is None:
        raise HTTPException(404, "Parking location not found")
    slots = parking_service.slots_view(db, loc, viewer, booking_date, start_time, end_time)
    if vehicle_type:
        slots = [s for s in slots if s["vehicle_type"] == vehicle_type]
    if status:
        slots = [s for s in slots if s["status"] == status]
    return slots


@router.post("/locations/{location_id}/slots", response_model=list[SlotOut], status_code=201)
def create_slots(location_id: int, data: SlotCreate, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    loc = db.get(ParkingLocation, location_id)
    if loc is None:
        raise HTTPException(404, "Parking location not found")
    created = parking_service.add_slots(db, loc, data.vehicle_type, data.count, data.prefix)
    db.commit()
    ids = {s.id for s in created}
    return [s for s in parking_service.slots_view(db, loc, admin) if s["id"] in ids]


@router.put("/slots/{slot_id}", response_model=SlotOut)
def update_slot(slot_id: int, data: SlotUpdate, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    slot = db.get(ParkingSlot, slot_id)
    if slot is None:
        raise HTTPException(404, "Parking slot not found")
    parking_service.update_slot(db, slot, data.status, data.vehicle_type, admin)
    return next(s for s in parking_service.slots_view(db, slot.location, admin) if s["id"] == slot_id)


@router.delete("/slots/{slot_id}", status_code=204)
def delete_slot(slot_id: int, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    slot = db.get(ParkingSlot, slot_id)
    if slot is None:
        raise HTTPException(404, "Parking slot not found")
    loc = slot.location
    if slot not in parking_service._removable_slots(db, loc):
        raise HTTPException(409, "Slot is occupied, reserved or has upcoming bookings")
    loc.slots.remove(slot)
    db.delete(slot)
    parking_service.recalc_location(loc)
    db.commit()


@router.get("/slots/{slot_id}/history")
def slot_history(slot_id: int, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    slot = db.get(ParkingSlot, slot_id)
    if slot is None:
        raise HTTPException(404, "Parking slot not found")
    return {"slot_id": slot.id, "slot_number": slot.slot_number, "location_name": slot.location.name,
            "events": parking_service.slot_history(db, slot)}
