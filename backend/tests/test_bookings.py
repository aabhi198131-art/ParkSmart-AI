import threading
from datetime import date, datetime, time, timedelta

import pytest
from fastapi import HTTPException

TOMORROW = (date.today() + timedelta(days=1)).isoformat()


def _slots(client, lid, **params):
    return client.get(f"/api/parking/locations/{lid}/slots", params=params).json()


def _car_slot(client, lid):
    """A car bay that can take a future booking: prefer one that is free right now, else any non-disabled bay.
    (Bookings for tomorrow do not depend on the bay's current status, and the demo occupancy depends on the hour.)"""
    cars = [s for s in _slots(client, lid) if s["vehicle_type"] == "car" and s["status"] != "disabled"]
    return next((s for s in cars if s["status"] == "available"), cars[0])


def test_successful_booking_and_price(client, driver_h, test_location):
    slot = _car_slot(client, test_location["id"])
    r = client.post("/api/bookings", json={"slot_id": slot["id"], "booking_date": TOMORROW, "start_time": "10:00",
                                           "end_time": "12:30"}, headers=driver_h)
    assert r.status_code == 201, r.text
    b = r.json()
    assert b["status"] == "confirmed" and b["duration"] == 2.5
    assert b["total_price"] == pytest.approx(2.5 * 50)
    assert b["booking_reference"].startswith("PS")
    assert any(x["id"] == b["id"] for x in client.get("/api/bookings/my", headers=driver_h).json()["items"])
    assert client.get(f"/api/bookings/{b['id']}", headers=driver_h).status_code == 200


def test_bike_price_uses_bike_rate(client, driver_h, test_location):
    bike = next(s for s in _slots(client, test_location["id"]) if s["vehicle_type"] == "bike")
    b = client.post("/api/bookings", json={"slot_id": bike["id"], "booking_date": TOMORROW, "start_time": "08:00",
                                           "end_time": "10:00"}, headers=driver_h).json()
    assert b["total_price"] == pytest.approx(2 * 20)


def test_double_and_overlapping_booking_rejected(client, driver_h, driver2_h, test_location):
    slot = _car_slot(client, test_location["id"])
    base = {"slot_id": slot["id"], "booking_date": TOMORROW}
    assert client.post("/api/bookings", json={**base, "start_time": "14:00", "end_time": "16:00"}, headers=driver_h).status_code == 201
    # exact duplicate
    assert client.post("/api/bookings", json={**base, "start_time": "14:00", "end_time": "16:00"}, headers=driver2_h).status_code == 409
    # partial overlap
    assert client.post("/api/bookings", json={**base, "start_time": "15:30", "end_time": "17:00"}, headers=driver2_h).status_code == 409
    # adjacent window is fine
    assert client.post("/api/bookings", json={**base, "start_time": "16:00", "end_time": "17:00"}, headers=driver2_h).status_code == 201
    # slot listing for the window reflects the booking
    listed = _slots(client, test_location["id"], booking_date=TOMORROW, start_time="14:30", end_time="15:00")
    assert next(s for s in listed if s["id"] == slot["id"])["bookable"] is False


def test_booking_validation_rules(client, driver_h, admin_h, test_location):
    slot = _car_slot(client, test_location["id"])
    yesterday = (date.today() - timedelta(days=1)).isoformat()
    r = client.post("/api/bookings", json={"slot_id": slot["id"], "booking_date": yesterday, "start_time": "10:00", "end_time": "11:00"}, headers=driver_h)
    assert r.status_code == 422
    r = client.post("/api/bookings", json={"slot_id": slot["id"], "booking_date": TOMORROW, "start_time": "10:00", "end_time": "10:15"}, headers=driver_h)
    assert r.status_code == 422  # below minimum duration
    r = client.post("/api/bookings", json={"slot_id": slot["id"], "booking_date": TOMORROW, "start_time": "11:00", "end_time": "10:00"}, headers=driver_h)
    assert r.status_code == 422
    assert client.post("/api/bookings", json={"slot_id": 999999, "booking_date": TOMORROW, "start_time": "10:00", "end_time": "11:00"}, headers=driver_h).status_code == 404
    assert client.post("/api/bookings", json={"slot_id": slot["id"], "booking_date": TOMORROW, "start_time": "10:00", "end_time": "11:00"}).status_code == 401
    # disabled slot
    client.put(f"/api/parking/slots/{slot['id']}", json={"status": "disabled"}, headers=admin_h)
    r = client.post("/api/bookings", json={"slot_id": slot["id"], "booking_date": TOMORROW, "start_time": "10:00", "end_time": "11:00"}, headers=driver_h)
    assert r.status_code == 409


def test_outside_operating_hours(client, driver_h):
    locs = client.get("/api/parking/locations", params={"q": "Racecourse Road"}).json()["items"]
    slot = _car_slot(client, locs[0]["id"])  # opens 06:00
    r = client.post("/api/bookings", json={"slot_id": slot["id"], "booking_date": TOMORROW, "start_time": "04:00", "end_time": "07:00"}, headers=driver_h)
    assert r.status_code == 422 and "operates" in r.json()["detail"]


def test_cancellation_rules(client, driver_h, driver2_h, admin_h, test_location):
    slot = _car_slot(client, test_location["id"])
    b = client.post("/api/bookings", json={"slot_id": slot["id"], "booking_date": TOMORROW, "start_time": "18:00", "end_time": "19:00"}, headers=driver_h).json()
    assert client.patch(f"/api/bookings/{b['id']}/cancel", headers=driver2_h).status_code == 404  # not visible to others
    r = client.patch(f"/api/bookings/{b['id']}/cancel", headers=driver_h)
    assert r.status_code == 200 and r.json()["status"] == "cancelled"
    assert client.patch(f"/api/bookings/{b['id']}/cancel", headers=driver_h).status_code == 409
    # the window is free again
    assert client.post("/api/bookings", json={"slot_id": slot["id"], "booking_date": TOMORROW, "start_time": "18:00", "end_time": "19:00"}, headers=driver2_h).status_code == 201
    assert client.get("/api/bookings", params={"q": b["booking_reference"]}, headers=admin_h).json()["total"] == 1


# ---------------------------------------------------------------- same-day bookings (service level, injected clock)
def _today_at(h, m=0):
    return datetime.combine(date.today(), time(h, m))


def _loc_and_user(db, test_location, email="driver@parksmart.ai"):
    from app.models import ParkingLocation, User

    return db.get(ParkingLocation, test_location["id"]), db.query(User).filter_by(email=email).first()


def test_same_day_booking_reserves_slot_and_cancel_restores(db, test_location):
    from app.schemas import BookingCreate
    from app.services import booking_service
    from app.services.availability_service import location_availability

    loc, user = _loc_and_user(db, test_location)
    now = _today_at(10)
    slot = next(s for s in loc.slots if s.vehicle_type == "car" and s.status == "available")
    before = location_availability(db, loc)
    b = booking_service.create_booking(db, user, BookingCreate(slot_id=slot.id, booking_date=now.date(),
                                                               start_time=time(10, 0), end_time=time(12, 0)), now=now)
    db.refresh(slot)
    assert slot.status == "reserved"
    after = location_availability(db, loc)
    assert after["available"] == before["available"] - 1 and after["reserved"] == before["reserved"] + 1
    # a reserved slot cannot be booked again today
    with pytest.raises(HTTPException) as e:
        booking_service.create_booking(db, user, BookingCreate(slot_id=slot.id, booking_date=now.date(),
                                                               start_time=time(13, 0), end_time=time(14, 0)), now=now)
    assert e.value.status_code == 409
    booking_service.cancel_booking(db, b, user, now=now + timedelta(minutes=5))
    db.refresh(slot)
    assert slot.status == "available"
    assert location_availability(db, loc)["available"] == before["available"]


def test_occupied_slot_cannot_be_booked_today(db, test_location):
    from app.schemas import BookingCreate
    from app.services import booking_service

    loc, user = _loc_and_user(db, test_location)
    slot = next(s for s in loc.slots if s.status == "available" and s.vehicle_type == "car")
    slot.status = "occupied"
    db.commit()
    with pytest.raises(HTTPException) as e:
        booking_service.create_booking(db, user, BookingCreate(slot_id=slot.id, booking_date=date.today(),
                                                               start_time=time(10, 0), end_time=time(11, 0)), now=_today_at(10))
    assert e.value.status_code == 409


def test_maintenance_completes_finished_bookings(db, test_location):
    from app.schemas import BookingCreate
    from app.services import booking_service

    loc, user = _loc_and_user(db, test_location)
    slot = next(s for s in loc.slots if s.status == "available" and s.vehicle_type == "car")
    b = booking_service.create_booking(db, user, BookingCreate(slot_id=slot.id, booking_date=date.today(),
                                                               start_time=time(9, 0), end_time=time(10, 0)), now=_today_at(9))
    booking_service.run_maintenance(db, now=_today_at(10, 30))
    db.refresh(b)
    db.refresh(slot)
    assert b.status == "completed" and slot.status == "available"


def test_concurrent_booking_only_one_wins(test_location):
    """Ten threads try to book the same slot/window at once – exactly one must succeed."""
    from app.database import SessionLocal
    from app.models import ParkingLocation, User
    from app.schemas import BookingCreate
    from app.services import booking_service

    s0 = SessionLocal()
    loc = s0.get(ParkingLocation, test_location["id"])
    slot_id = next(s.id for s in loc.slots if s.status == "available" and s.vehicle_type == "car")
    users = [u.id for u in s0.query(User).filter(User.role == "driver").limit(3)]
    s0.close()
    results = []
    d = date.today() + timedelta(days=2)

    def attempt(i):
        s = SessionLocal()
        try:
            user = s.get(User, users[i % len(users)])
            booking_service.create_booking(s, user, BookingCreate(slot_id=slot_id, booking_date=d, start_time=time(9, 0), end_time=time(11, 0)))
            results.append("ok")
        except HTTPException as e:
            results.append(e.status_code)
        finally:
            s.close()

    threads = [threading.Thread(target=attempt, args=(i,)) for i in range(10)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert results.count("ok") == 1 and results.count(409) == 9
