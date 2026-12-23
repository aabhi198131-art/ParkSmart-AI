from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import ROLE_ADMIN, Booking, ParkingLocation, User
from ..schemas import BookingCreate, BookingOut
from ..security import get_current_user, require_admin
from ..services import booking_service

router = APIRouter(prefix="/api/bookings", tags=["Bookings"])


def _filtered(db: Session, *, user_id: int | None, q: str | None, status: str | None, location_id: int | None,
              date_from: date | None, date_to: date | None):
    query = db.query(Booking).join(User, Booking.user_id == User.id).join(ParkingLocation, Booking.location_id == ParkingLocation.id)
    if user_id is not None:
        query = query.filter(Booking.user_id == user_id)
    if q:
        like = f"%{q.lower()}%"
        query = query.filter(or_(func.lower(Booking.booking_reference).like(like), func.lower(User.full_name).like(like),
                                 func.lower(User.email).like(like), func.lower(ParkingLocation.name).like(like)))
    if status:
        query = query.filter(Booking.status.in_(status.split(",")))
    if location_id:
        query = query.filter(Booking.location_id == location_id)
    if date_from:
        query = query.filter(Booking.booking_date >= date_from)
    if date_to:
        query = query.filter(Booking.booking_date <= date_to)
    return query


def _page(query, page: int, page_size: int) -> dict:
    total = query.count()
    rows = (query.order_by(Booking.booking_date.desc(), Booking.start_time.desc(), Booking.id.desc())
            .offset((page - 1) * page_size).limit(page_size).all())
    return {"items": [BookingOut.model_validate(booking_service.booking_out(b)) for b in rows], "total": total,
            "page": page, "page_size": page_size}


@router.post("", response_model=BookingOut, status_code=201)
def create_booking(data: BookingCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    booking = booking_service.create_booking(db, user, data)
    return booking_service.booking_out(booking)


@router.get("/my")
def my_bookings(
    q: str | None = None,
    status: str | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    booking_service.run_maintenance(db)
    return _page(_filtered(db, user_id=user.id, q=q, status=status, location_id=None, date_from=None, date_to=None), page, page_size)


@router.get("", dependencies=[Depends(require_admin)])
def all_bookings(
    q: str | None = None,
    status: str | None = None,
    location_id: int | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    source: str | None = Query(None, pattern="^(user|simulation|seed)$"),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=200),
    db: Session = Depends(get_db),
):
    booking_service.run_maintenance(db)
    query = _filtered(db, user_id=None, q=q, status=status, location_id=location_id, date_from=date_from, date_to=date_to)
    if source:
        query = query.filter(Booking.source == source)
    return _page(query, page, page_size)


def _get(db: Session, booking_id: int, user: User) -> Booking:
    b = db.get(Booking, booking_id)
    if b is None or (user.role != ROLE_ADMIN and b.user_id != user.id):
        raise HTTPException(404, "Booking not found")
    return b


@router.get("/{booking_id}", response_model=BookingOut)
def get_booking(booking_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return booking_service.booking_out(_get(db, booking_id, user))


@router.patch("/{booking_id}/cancel", response_model=BookingOut)
def cancel_booking(booking_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    b = booking_service.cancel_booking(db, _get(db, booking_id, user), user,
                                       source="admin" if user.role == ROLE_ADMIN else "user")
    return booking_service.booking_out(b)


@router.patch("/{booking_id}/confirm", response_model=BookingOut)
def confirm_booking(booking_id: int, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    return booking_service.booking_out(booking_service.confirm_booking(db, _get(db, booking_id, admin)))
