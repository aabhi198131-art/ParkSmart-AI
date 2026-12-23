"""SQLAlchemy ORM models (normalized relational schema)."""
from __future__ import annotations

from datetime import date, datetime, time

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    Time,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base


def now() -> datetime:
    """Naive local wall-clock time used throughout the app (single-city deployment)."""
    return datetime.now().replace(microsecond=0)


# --- enums as string constants (kept simple & portable) --------------------------------------
ROLE_DRIVER, ROLE_ADMIN = "driver", "admin"
VEHICLE_TYPES = ("car", "bike", "ev")
SLOT_AVAILABLE, SLOT_OCCUPIED, SLOT_RESERVED, SLOT_DISABLED = "available", "occupied", "reserved", "disabled"
SLOT_STATUSES = (SLOT_AVAILABLE, SLOT_OCCUPIED, SLOT_RESERVED, SLOT_DISABLED)
LOC_ACTIVE, LOC_CLOSED, LOC_MAINTENANCE = "active", "closed", "maintenance"
LOCATION_STATUSES = (LOC_ACTIVE, LOC_CLOSED, LOC_MAINTENANCE)
B_PENDING, B_CONFIRMED, B_CANCELLED, B_COMPLETED, B_EXPIRED = "pending", "confirmed", "cancelled", "completed", "expired"
BOOKING_STATUSES = (B_PENDING, B_CONFIRMED, B_CANCELLED, B_COMPLETED, B_EXPIRED)
ACTIVE_BOOKING_STATUSES = (B_PENDING, B_CONFIRMED)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    full_name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    phone: Mapped[str | None] = mapped_column(String(20))
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[str] = mapped_column(String(20), default=ROLE_DRIVER, index=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)

    vehicles: Mapped[list[Vehicle]] = relationship(back_populates="user", cascade="all, delete-orphan")
    bookings: Mapped[list[Booking]] = relationship(back_populates="user")

    __table_args__ = (CheckConstraint("role in ('driver','admin')", name="ck_user_role"),)


class Vehicle(Base):
    __tablename__ = "vehicles"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    vehicle_type: Mapped[str] = mapped_column(String(10))
    vehicle_number: Mapped[str] = mapped_column(String(20))
    nickname: Mapped[str | None] = mapped_column(String(60))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)

    user: Mapped[User] = relationship(back_populates="vehicles")

    __table_args__ = (
        UniqueConstraint("user_id", "vehicle_number", name="uq_vehicle_user_number"),
        CheckConstraint("vehicle_type in ('car','bike','ev')", name="ck_vehicle_type"),
    )


class ParkingLocation(Base):
    __tablename__ = "parking_locations"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120), unique=True)
    address: Mapped[str] = mapped_column(String(255))
    city: Mapped[str] = mapped_column(String(80), default="Hassan", index=True)
    latitude: Mapped[float] = mapped_column(Float)
    longitude: Mapped[float] = mapped_column(Float)
    total_capacity: Mapped[int] = mapped_column(Integer, default=0)
    hourly_price: Mapped[float] = mapped_column(Float)  # car / EV hourly price (INR)
    bike_hourly_price: Mapped[float] = mapped_column(Float)  # two-wheeler hourly price (INR)
    opening_time: Mapped[time] = mapped_column(Time)
    closing_time: Mapped[time] = mapped_column(Time)
    vehicle_types: Mapped[str] = mapped_column(String(40), default="car,bike")
    ev_charging: Mapped[bool] = mapped_column(Boolean, default=False)
    ev_charger_status: Mapped[str] = mapped_column(String(20), default="none")  # operational | maintenance | none
    status: Mapped[str] = mapped_column(String(20), default=LOC_ACTIVE, index=True)
    category: Mapped[str] = mapped_column(String(30), default="general")  # demand profile category
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)

    slots: Mapped[list[ParkingSlot]] = relationship(
        back_populates="location", cascade="all, delete-orphan", order_by="ParkingSlot.slot_number"
    )

    __table_args__ = (
        CheckConstraint("total_capacity >= 0", name="ck_loc_capacity"),
        CheckConstraint("hourly_price >= 0 AND bike_hourly_price >= 0", name="ck_loc_price"),
    )


class ParkingSlot(Base):
    __tablename__ = "parking_slots"

    id: Mapped[int] = mapped_column(primary_key=True)
    location_id: Mapped[int] = mapped_column(ForeignKey("parking_locations.id", ondelete="CASCADE"), index=True)
    slot_number: Mapped[str] = mapped_column(String(12))
    vehicle_type: Mapped[str] = mapped_column(String(10), default="car")
    status: Mapped[str] = mapped_column(String(12), default=SLOT_AVAILABLE, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=now, onupdate=now)

    location: Mapped[ParkingLocation] = relationship(back_populates="slots")

    __table_args__ = (
        UniqueConstraint("location_id", "slot_number", name="uq_slot_location_number"),
        CheckConstraint("status in ('available','occupied','reserved','disabled')", name="ck_slot_status"),
        CheckConstraint("vehicle_type in ('car','bike','ev')", name="ck_slot_vehicle"),
    )


class Booking(Base):
    __tablename__ = "bookings"

    id: Mapped[int] = mapped_column(primary_key=True)
    booking_reference: Mapped[str] = mapped_column(String(20), unique=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    location_id: Mapped[int] = mapped_column(ForeignKey("parking_locations.id", ondelete="CASCADE"), index=True)
    slot_id: Mapped[int] = mapped_column(ForeignKey("parking_slots.id", ondelete="CASCADE"), index=True)
    vehicle_id: Mapped[int | None] = mapped_column(ForeignKey("vehicles.id", ondelete="SET NULL"))
    vehicle_type: Mapped[str] = mapped_column(String(10), default="car")
    booking_date: Mapped[date] = mapped_column(Date, index=True)
    start_time: Mapped[time] = mapped_column(Time)
    end_time: Mapped[time] = mapped_column(Time)
    duration: Mapped[float] = mapped_column(Float)  # hours
    hourly_price: Mapped[float] = mapped_column(Float)
    total_price: Mapped[float] = mapped_column(Float)  # estimated / demo amount – no payment taken
    status: Mapped[str] = mapped_column(String(12), default=B_CONFIRMED, index=True)
    source: Mapped[str] = mapped_column(String(20), default="user")  # user | simulation | seed
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime)

    user: Mapped[User] = relationship(back_populates="bookings")
    location: Mapped[ParkingLocation] = relationship()
    slot: Mapped[ParkingSlot] = relationship()

    __table_args__ = (
        Index("ix_booking_slot_date", "slot_id", "booking_date"),
        CheckConstraint("end_time > start_time", name="ck_booking_window"),
        CheckConstraint(
            "status in ('pending','confirmed','cancelled','completed','expired')", name="ck_booking_status"
        ),
    )


class ParkingHistory(Base):
    """Occupancy snapshots. source = synthetic (generated demo history) | live (app snapshots)."""

    __tablename__ = "parking_history"

    id: Mapped[int] = mapped_column(primary_key=True)
    location_id: Mapped[int] = mapped_column(ForeignKey("parking_locations.id", ondelete="CASCADE"))
    timestamp: Mapped[datetime] = mapped_column(DateTime)
    total_capacity: Mapped[int] = mapped_column(Integer)
    occupied_count: Mapped[int] = mapped_column(Integer)
    available_count: Mapped[int] = mapped_column(Integer)
    arrivals: Mapped[int | None] = mapped_column(Integer)
    departures: Mapped[int | None] = mapped_column(Integer)
    source: Mapped[str] = mapped_column(String(12), default="synthetic")

    __table_args__ = (Index("ix_history_loc_ts", "location_id", "timestamp"),)


class ParkingEvent(Base):
    __tablename__ = "parking_events"

    id: Mapped[int] = mapped_column(primary_key=True)
    location_id: Mapped[int] = mapped_column(ForeignKey("parking_locations.id", ondelete="CASCADE"), index=True)
    slot_id: Mapped[int | None] = mapped_column(ForeignKey("parking_slots.id", ondelete="SET NULL"))
    event_type: Mapped[str] = mapped_column(String(30))
    timestamp: Mapped[datetime] = mapped_column(DateTime, default=now, index=True)
    source: Mapped[str] = mapped_column(String(20), default="system")  # simulation | user | admin | seed | system
    details: Mapped[str | None] = mapped_column(Text)


class PredictionHistory(Base):
    __tablename__ = "prediction_history"

    id: Mapped[int] = mapped_column(primary_key=True)
    location_id: Mapped[int] = mapped_column(ForeignKey("parking_locations.id", ondelete="CASCADE"), index=True)
    prediction_horizon: Mapped[int] = mapped_column(Integer)  # minutes
    predicted_occupied: Mapped[int] = mapped_column(Integer)
    predicted_available: Mapped[int] = mapped_column(Integer)
    model_version: Mapped[str] = mapped_column(String(60))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now, index=True)


class SimulationScenario(Base):
    __tablename__ = "simulation_scenarios"

    id: Mapped[int] = mapped_column(primary_key=True)
    scenario_name: Mapped[str] = mapped_column(String(120))
    scenario_type: Mapped[str] = mapped_column(String(40))
    parameters: Mapped[str] = mapped_column(Text)  # JSON
    result: Mapped[str] = mapped_column(Text)  # JSON
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)


class SystemConfiguration(Base):
    __tablename__ = "system_configuration"

    id: Mapped[int] = mapped_column(primary_key=True)
    configuration_key: Mapped[str] = mapped_column(String(80), unique=True)
    configuration_value: Mapped[str] = mapped_column(Text)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=now, onupdate=now)
