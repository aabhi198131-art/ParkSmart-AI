"""Pydantic request/response schemas."""
from __future__ import annotations

import re
from datetime import date, datetime, time
from typing import Any, Generic, Literal, TypeVar

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

VehicleType = Literal["car", "bike", "ev"]
SlotStatus = Literal["available", "occupied", "reserved", "disabled"]
LocationStatus = Literal["active", "closed", "maintenance"]

T = TypeVar("T")


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class Page(BaseModel, Generic[T]):
    items: list[T]
    total: int
    page: int
    page_size: int


# ---------------------------------------------------------------- auth / users
class RegisterRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    phone: str | None = Field(default=None, max_length=20)
    password: str = Field(min_length=8, max_length=128)

    @field_validator("password")
    @classmethod
    def strong_password(cls, v: str) -> str:
        if not re.search(r"[A-Za-z]", v) or not re.search(r"\d", v):
            raise ValueError("Password must contain at least one letter and one number")
        return v

    @field_validator("phone")
    @classmethod
    def valid_phone(cls, v: str | None) -> str | None:
        if v in (None, ""):
            return None
        if not re.fullmatch(r"\+?[0-9 \-]{7,20}", v):
            raise ValueError("Enter a valid phone number")
        return v

    @field_validator("full_name")
    @classmethod
    def strip_name(cls, v: str) -> str:
        return v.strip()


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class UserOut(ORM):
    id: int
    full_name: str
    email: str
    phone: str | None
    role: str
    is_active: bool
    created_at: datetime


class AdminUserOut(UserOut):
    booking_count: int = 0
    vehicle_count: int = 0


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class ProfileUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    phone: str | None = Field(default=None, max_length=20)


class PasswordChange(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=128)


class UserAdminUpdate(BaseModel):
    is_active: bool | None = None
    role: Literal["driver", "admin"] | None = None


class VehicleIn(BaseModel):
    vehicle_type: VehicleType
    vehicle_number: str = Field(min_length=4, max_length=20)
    nickname: str | None = Field(default=None, max_length=60)

    @field_validator("vehicle_number")
    @classmethod
    def normalise(cls, v: str) -> str:
        v = v.upper().strip()
        if not re.fullmatch(r"[A-Z0-9 \-]{4,20}", v):
            raise ValueError("Vehicle number may only contain letters, digits, spaces and hyphens")
        return v


class VehicleOut(ORM):
    id: int
    vehicle_type: str
    vehicle_number: str
    nickname: str | None
    created_at: datetime


# ---------------------------------------------------------------- locations / slots
class LocationBase(BaseModel):
    name: str = Field(min_length=3, max_length=120)
    address: str = Field(min_length=3, max_length=255)
    city: str = Field(default="Hassan", max_length=80)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    hourly_price: float = Field(ge=0, le=10000)
    bike_hourly_price: float = Field(ge=0, le=10000)
    opening_time: time
    closing_time: time
    ev_charging: bool = False
    ev_charger_status: Literal["operational", "maintenance", "none"] = "none"
    status: LocationStatus = "active"
    category: str = Field(default="general", max_length=30)

    @model_validator(mode="after")
    def check_hours(self):
        if self.closing_time <= self.opening_time:
            raise ValueError("Closing time must be after opening time")
        if not self.ev_charging:
            self.ev_charger_status = "none"
        elif self.ev_charger_status == "none":
            self.ev_charger_status = "operational"
        return self


class LocationCreate(LocationBase):
    car_slots: int = Field(default=10, ge=0, le=500)
    bike_slots: int = Field(default=0, ge=0, le=500)
    ev_slots: int = Field(default=0, ge=0, le=200)

    @model_validator(mode="after")
    def check_slots(self):
        if self.car_slots + self.bike_slots + self.ev_slots < 1:
            raise ValueError("A facility needs at least one parking slot")
        if self.ev_slots and not self.ev_charging:
            raise ValueError("EV slots require EV charging to be enabled")
        return self


class LocationUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=3, max_length=120)
    address: str | None = Field(default=None, min_length=3, max_length=255)
    city: str | None = Field(default=None, max_length=80)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    hourly_price: float | None = Field(default=None, ge=0, le=10000)
    bike_hourly_price: float | None = Field(default=None, ge=0, le=10000)
    opening_time: time | None = None
    closing_time: time | None = None
    ev_charging: bool | None = None
    ev_charger_status: Literal["operational", "maintenance", "none"] | None = None
    status: LocationStatus | None = None
    category: str | None = Field(default=None, max_length=30)
    total_capacity: int | None = Field(default=None, ge=1, le=2000)


class Availability(BaseModel):
    total: int
    available: int
    occupied: int
    reserved: int
    disabled: int
    occupancy_pct: float
    by_type: dict[str, dict[str, int]]
    demand_level: str


class LocationOut(BaseModel):
    id: int
    name: str
    address: str
    city: str
    latitude: float
    longitude: float
    total_capacity: int
    hourly_price: float
    bike_hourly_price: float
    opening_time: time
    closing_time: time
    vehicle_types: list[str]
    ev_charging: bool
    ev_charger_status: str
    ev_slots: int
    status: str
    category: str
    is_demo: bool
    is_open_now: bool
    availability: Availability
    distance_km: float | None = None
    recommendation_score: float | None = None
    predicted_available_60: int | None = None
    created_at: datetime


class SlotCreate(BaseModel):
    vehicle_type: VehicleType = "car"
    count: int = Field(default=1, ge=1, le=100)
    prefix: str | None = Field(default=None, max_length=4)


class SlotUpdate(BaseModel):
    status: SlotStatus | None = None
    vehicle_type: VehicleType | None = None


class SlotBookingInfo(BaseModel):
    booking_reference: str
    start_time: time
    end_time: time
    booking_date: date
    driver_name: str | None = None


class SlotOut(BaseModel):
    id: int
    location_id: int
    location_name: str
    slot_number: str
    vehicle_type: str
    status: str
    bookable: bool
    unavailable_reason: str | None = None
    booking: SlotBookingInfo | None = None


# ---------------------------------------------------------------- bookings
class BookingCreate(BaseModel):
    slot_id: int
    booking_date: date
    start_time: time
    end_time: time
    vehicle_id: int | None = None

    @model_validator(mode="after")
    def check_window(self):
        if self.end_time <= self.start_time:
            raise ValueError("End time must be after start time")
        return self


class BookingOut(BaseModel):
    id: int
    booking_reference: str
    user_id: int
    driver_name: str
    driver_email: str
    location_id: int
    location_name: str
    location_address: str
    latitude: float
    longitude: float
    slot_id: int
    slot_number: str
    vehicle_type: str
    vehicle_number: str | None
    booking_date: date
    start_time: time
    end_time: time
    duration: float
    hourly_price: float
    total_price: float
    status: str
    source: str
    created_at: datetime
    cancelled_at: datetime | None
    price_note: str = "Estimated demo amount – no payment is collected in this prototype."


# ---------------------------------------------------------------- misc
class SimulationEventIn(BaseModel):
    event_type: Literal[
        "vehicle_entry",
        "vehicle_exit",
        "reservation",
        "cancellation",
        "demand_increase",
        "demand_decrease",
        "facility_unavailable",
        "facility_available",
    ]
    location_id: int | None = None
    count: int = Field(default=1, ge=1, le=200)
    percent: float | None = Field(default=None, ge=1, le=100)


class SimulationStartIn(BaseModel):
    speed: float = Field(default=1.0, ge=0.25, le=10)
    scenario: Literal["normal", "rush_hour", "evening_exodus", "event_surge"] = "normal"
    seed: int | None = None
    target_location_id: int | None = None


class ScenarioIn(BaseModel):
    scenario_type: Literal[
        "mall_surge", "public_event", "facility_closure", "vehicles_leave", "peak_hour_multi", "search_crowding"
    ]
    location_id: int | None = None
    drivers: int | None = Field(default=None, ge=1, le=1000)
    demand_increase_pct: float | None = Field(default=None, ge=0, le=500)
    vehicles_leaving: int | None = Field(default=None, ge=1, le=500)
    seed: int | None = None
    apply_to_live: bool = False


class SettingsUpdate(BaseModel):
    values: dict[str, Any]


class SavingsIn(BaseModel):
    search_time_without_min: float = Field(default=15, ge=0, le=240)
    search_time_with_min: float = Field(default=4, ge=0, le=240)
    cruising_speed_kmh: float = Field(default=12, gt=0, le=80)
    fuel_consumption_l_per_100km: float = Field(default=9, gt=0, le=60)
    fuel_price_per_l: float = Field(default=102.9, ge=0, le=1000)
    trips_per_month: int = Field(default=20, ge=0, le=500)
    value_of_time_per_hour: float = Field(default=0, ge=0, le=100000)
