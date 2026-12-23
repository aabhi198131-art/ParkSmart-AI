from __future__ import annotations

import re

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import ACTIVE_BOOKING_STATUSES, ROLE_DRIVER, Booking, User, Vehicle
from ..schemas import (
    AdminUserOut,
    LoginRequest,
    PasswordChange,
    ProfileUpdate,
    RegisterRequest,
    TokenResponse,
    UserAdminUpdate,
    UserOut,
    VehicleIn,
    VehicleOut,
)
from ..security import create_access_token, get_current_user, hash_password, require_admin, verify_password

router = APIRouter(prefix="/api/auth", tags=["Authentication"])
users_router = APIRouter(prefix="/api/users", tags=["Users & Vehicles"])


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register(data: RegisterRequest, db: Session = Depends(get_db)):
    email = data.email.lower()
    if db.query(User.id).filter(func.lower(User.email) == email).first():
        raise HTTPException(status.HTTP_409_CONFLICT, "An account with this email already exists")
    user = User(full_name=data.full_name, email=email, phone=data.phone,
                password_hash=hash_password(data.password), role=ROLE_DRIVER)
    db.add(user)
    db.commit()
    db.refresh(user)
    return TokenResponse(access_token=create_access_token(user), user=UserOut.model_validate(user))


@router.post("/login", response_model=TokenResponse)
def login(data: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(func.lower(User.email) == data.email.lower()).first()
    if user is None or not verify_password(data.password, user.password_hash):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid email or password")
    if not user.is_active:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "This account has been deactivated")
    return TokenResponse(access_token=create_access_token(user), user=UserOut.model_validate(user))


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)):
    return user


@router.put("/me", response_model=UserOut)
def update_me(data: ProfileUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if data.full_name is not None:
        user.full_name = data.full_name.strip()
    if data.phone is not None:
        user.phone = data.phone or None
    db.commit()
    db.refresh(user)
    return user


@router.post("/change-password", status_code=204)
def change_password(data: PasswordChange, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not verify_password(data.current_password, user.password_hash):
        raise HTTPException(400, "Current password is incorrect")
    if not re.search(r"[A-Za-z]", data.new_password) or not re.search(r"\d", data.new_password):
        raise HTTPException(422, "Password must contain at least one letter and one number")
    user.password_hash = hash_password(data.new_password)
    db.commit()


# ------------------------------------------------------------------------------------------ vehicles
@users_router.get("/me/vehicles", response_model=list[VehicleOut])
def my_vehicles(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return db.query(Vehicle).filter_by(user_id=user.id).order_by(Vehicle.id).all()


@users_router.post("/me/vehicles", response_model=VehicleOut, status_code=201)
def add_vehicle(data: VehicleIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if db.query(Vehicle.id).filter_by(user_id=user.id, vehicle_number=data.vehicle_number).first():
        raise HTTPException(409, "This vehicle is already in your profile")
    if db.query(Vehicle).filter_by(user_id=user.id).count() >= 10:
        raise HTTPException(409, "You can register at most 10 vehicles")
    v = Vehicle(user_id=user.id, **data.model_dump())
    db.add(v)
    db.commit()
    db.refresh(v)
    return v


@users_router.delete("/me/vehicles/{vehicle_id}", status_code=204)
def delete_vehicle(vehicle_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    v = db.get(Vehicle, vehicle_id)
    if v is None or v.user_id != user.id:
        raise HTTPException(404, "Vehicle not found")
    db.delete(v)
    db.commit()


# ------------------------------------------------------------------------------------------ admin: users
@users_router.get("", dependencies=[Depends(require_admin)])
def list_users(
    q: str | None = None,
    role: str | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    query = db.query(User)
    if q:
        like = f"%{q.lower()}%"
        query = query.filter(or_(func.lower(User.full_name).like(like), func.lower(User.email).like(like)))
    if role:
        query = query.filter(User.role == role)
    total = query.count()
    users = query.order_by(User.id).offset((page - 1) * page_size).limit(page_size).all()
    ids = [u.id for u in users]
    bc = dict(db.query(Booking.user_id, func.count()).filter(Booking.user_id.in_(ids)).group_by(Booking.user_id).all())
    vc = dict(db.query(Vehicle.user_id, func.count()).filter(Vehicle.user_id.in_(ids)).group_by(Vehicle.user_id).all())
    items = [
        AdminUserOut.model_validate(u).model_copy(update={"booking_count": bc.get(u.id, 0), "vehicle_count": vc.get(u.id, 0)})
        for u in users
    ]
    return {"items": items, "total": total, "page": page, "page_size": page_size}


@users_router.patch("/{user_id}", response_model=UserOut)
def admin_update_user(user_id: int, data: UserAdminUpdate, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(404, "User not found")
    if user.id == admin.id and (data.is_active is False or (data.role and data.role != admin.role)):
        raise HTTPException(409, "You cannot deactivate or demote your own account")
    if data.is_active is False:
        active = db.query(Booking).filter(Booking.user_id == user.id, Booking.status.in_(ACTIVE_BOOKING_STATUSES)).count()
        if active:
            raise HTTPException(409, f"User has {active} active booking(s); cancel them before deactivating")
    if data.is_active is not None:
        user.is_active = data.is_active
    if data.role is not None:
        user.role = data.role
    db.commit()
    db.refresh(user)
    return user
