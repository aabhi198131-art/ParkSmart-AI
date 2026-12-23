"""Simulation engine, what-if scenarios and end-to-end integration tests."""
from datetime import date, timedelta


def _avail(client, lid):
    return client.get(f"/api/parking/locations/{lid}").json()["availability"]


def test_vehicle_entry_and_exit(client, admin_h, fresh):
    before = _avail(client, 1)
    r = client.post("/api/simulation/event", json={"event_type": "vehicle_entry", "location_id": 1, "count": 2}, headers=admin_h)
    assert r.status_code == 200 and r.json()["count"] == min(2, before["available"])
    mid = _avail(client, 1)
    assert mid["occupied"] == before["occupied"] + r.json()["count"]
    client.post("/api/simulation/event", json={"event_type": "vehicle_exit", "location_id": 1, "count": 1}, headers=admin_h)
    assert _avail(client, 1)["occupied"] == mid["occupied"] - 1
    events = client.get("/api/simulation/status").json()["recent_events"]
    assert events[0]["event_type"] == "vehicle_exit" and events[0]["source"] == "simulation"


def test_reservation_and_cancellation_events(client, admin_h, fresh, db):
    from app.models import Booking

    loc_id = 4  # Railway Station Parking – open 24h
    r = client.post("/api/simulation/event", json={"event_type": "reservation", "location_id": loc_id}, headers=admin_h).json()
    sim_bookings = db.query(Booking).filter_by(source="simulation").all()
    if r["count"]:  # may legitimately be 0 close to midnight (window would cross the day)
        assert len(sim_bookings) == 1 and sim_bookings[0].status == "confirmed"
        c = client.post("/api/simulation/event", json={"event_type": "cancellation"}, headers=admin_h).json()
        assert c["count"] == 1
        db.expire_all()
        assert db.query(Booking).filter_by(source="simulation").first().status == "cancelled"


def test_demand_increase_and_facility_outage(client, admin_h, fresh):
    before = _avail(client, 2)
    r = client.post("/api/simulation/event", json={"event_type": "demand_increase", "location_id": 2, "percent": 50}, headers=admin_h)
    assert r.status_code == 200
    after = _avail(client, 2)
    assert after["available"] < before["available"] or before["available"] == 0
    client.post("/api/simulation/event", json={"event_type": "facility_unavailable", "location_id": 2}, headers=admin_h)
    rec = client.get("/api/ai/recommend", params={"lat": 13.0031, "lng": 76.1006, "max_distance": 10}).json()
    assert 2 not in [x["location_id"] for x in rec["results"]]
    client.post("/api/simulation/event", json={"event_type": "facility_available", "location_id": 2}, headers=admin_h)


def test_engine_ticks_are_deterministic(client, admin_h):
    def run():
        client.post("/api/simulation/reset", headers=admin_h)
        client.post("/api/simulation/start", json={"speed": 1, "seed": 99}, headers=admin_h)
        client.post("/api/simulation/pause", headers=admin_h)
        r = client.post("/api/simulation/step", params={"ticks": 5}, headers=admin_h).json()
        return [(e["event_type"], e["location_id"], e["slot_number"]) for e in r["events"]]

    a, b = run(), run()
    assert a and a == b
    client.post("/api/simulation/reset", headers=admin_h)


def test_engine_controls(client, admin_h, fresh):
    s = client.post("/api/simulation/start", json={"speed": 2, "scenario": "rush_hour"}, headers=admin_h).json()
    assert s["status"] == "running" and s["speed"] == 2
    assert client.post("/api/simulation/pause", headers=admin_h).json()["status"] == "paused"
    assert client.post("/api/simulation/resume", headers=admin_h).json()["status"] == "running"
    assert client.post("/api/simulation/speed", params={"value": 5}, headers=admin_h).json()["speed"] == 5
    client.post("/api/simulation/pause", headers=admin_h)


def test_reset_restores_seed_state(client, admin_h, driver_h):
    client.post("/api/simulation/reset", headers=admin_h)
    initial = client.get("/api/dashboard/summary").json()
    client.post("/api/simulation/event", json={"event_type": "demand_increase", "location_id": 1, "percent": 100}, headers=admin_h)
    assert client.get("/api/dashboard/summary").json()["available"] < initial["available"]
    client.post("/api/simulation/reset", headers=admin_h)
    restored = client.get("/api/dashboard/summary").json()
    assert {k: restored[k] for k in ("total", "occupied", "reserved")} == {k: initial[k] for k in ("total", "occupied", "reserved")}


def test_what_if_scenarios(client, admin_h, fresh):
    for t in ("mall_surge", "public_event", "facility_closure", "vehicles_leave", "peak_hour_multi", "search_crowding"):
        r = client.post("/api/simulation/scenario", json={"scenario_type": t, "seed": 5}, headers=admin_h)
        assert r.status_code == 200, (t, r.text)
        d = r.json()
        assert d["is_simulated"] and d["drivers"] > 0
        for mode in ("without_ai", "with_ai"):
            m = d[mode]
            assert m["parked"] + m["unparked"] == d["drivers"]
        # Guidance never strands more drivers. It is not always faster: when parking is plentiful
        # (e.g. at night) it can add a small detour, and the impact text must then say so, not claim a saving.
        assert d["with_ai"]["parked"] >= d["without_ai"]["parked"], t
        if d["with_ai"]["avg_search_time_min"] > d["without_ai"]["avg_search_time_min"]:
            assert "slower" in d["expected_impact"] and "saved" not in d["expected_impact"], t
    again = client.post("/api/simulation/scenario", json={"scenario_type": "mall_surge", "seed": 5}, headers=admin_h).json()
    first = client.post("/api/simulation/scenario", json={"scenario_type": "mall_surge", "seed": 5}, headers=admin_h).json()
    assert again["with_ai"] == first["with_ai"]  # deterministic
    assert len(client.get("/api/simulation/scenarios").json()["history"]) > 0
    # Under heavy, time-independent crowding, guidance must save search time.
    crowd = client.post("/api/simulation/scenario", json={"scenario_type": "search_crowding", "seed": 5, "drivers": 200}, headers=admin_h).json()
    assert crowd["with_ai"]["avg_search_time_min"] < crowd["without_ai"]["avg_search_time_min"]


def test_scenario_apply_to_live(client, admin_h, fresh):
    before = client.get("/api/dashboard/summary").json()["occupied"]
    d = client.post("/api/simulation/scenario", json={"scenario_type": "mall_surge", "seed": 1, "drivers": 10, "apply_to_live": True},
                    headers=admin_h).json()
    assert d["applied_events"] > 0
    assert client.get("/api/dashboard/summary").json()["occupied"] > before


# ------------------------------------------------------------------------------------------ integration
def test_end_to_end_booking_reflected_in_admin_dashboard(client, admin_h, driver_h, fresh):
    """Driver searches -> AI recommends -> driver books -> DB updates -> admin dashboard reflects the change."""
    rec = client.get("/api/ai/recommend", params={"lat": 13.0069, "lng": 76.0985}).json()
    top = rec["results"][0]
    d = (date.today() + timedelta(days=1)).isoformat()
    slots = client.get(f"/api/parking/locations/{top['location_id']}/slots",
                       params={"booking_date": d, "start_time": "10:00", "end_time": "12:00"}).json()
    slot = next(s for s in slots if s["bookable"] and s["vehicle_type"] == "car")
    before = client.get("/api/admin/overview", headers=admin_h).json()["metrics"]
    b = client.post("/api/bookings", json={"slot_id": slot["id"], "booking_date": d, "start_time": "10:00", "end_time": "12:00"},
                    headers=driver_h)
    assert b.status_code == 201
    after = client.get("/api/admin/overview", headers=admin_h).json()["metrics"]
    assert after["active_bookings"] == before["active_bookings"] + 1
    assert after["estimated_revenue"] == round(before["estimated_revenue"] + b.json()["total_price"], 2)
    assert any(x["booking_reference"] == b.json()["booking_reference"]
               for x in client.get("/api/bookings", headers=admin_h).json()["items"])


def test_demand_surge_changes_recommendation(client, admin_h, fresh):
    params = {"lat": 13.0069, "lng": 76.0985}
    first = client.get("/api/ai/recommend", params=params).json()["results"][0]
    lid = first["location_id"]
    for _ in range(3):
        client.post("/api/simulation/event", json={"event_type": "demand_increase", "location_id": lid, "percent": 100}, headers=admin_h)
    after = client.get("/api/ai/recommend", params=params).json()["results"]
    moved = next((x for x in after if x["location_id"] == lid), None)
    if moved is not None:  # a surge can never make a facility more attractive
        assert moved["available_now"] <= first["available_now"]
        assert moved["score"] <= first["score"]
    # a simulated closure must remove it from recommendations entirely
    r = client.post("/api/simulation/event", json={"event_type": "facility_unavailable", "location_id": lid}, headers=admin_h)
    assert r.status_code == 200, r.text
    closed = client.get("/api/ai/recommend", params=params).json()
    assert lid not in [x["location_id"] for x in closed["results"]]
    assert any(x["location_id"] == lid for x in closed["excluded"])


def test_admin_reports_and_export(client, admin_h):
    assert client.get("/api/admin/reports", params={"period": "monthly"}, headers=admin_h).json()["items"]
    r = client.get("/api/admin/reports/bookings.csv", headers=admin_h)
    assert r.status_code == 200 and r.text.startswith("booking_reference")
    assert len(client.get("/api/admin/revenue", headers=admin_h).json()["daily"]) == 30
    occ = client.get("/api/admin/occupancy", params={"hours": 24}, headers=admin_h).json()
    assert occ["series"] and all(0 <= p["occupancy_pct"] <= 100 for p in occ["series"])


def test_settings_validation(client, admin_h):
    r = client.put("/api/admin/settings", json={"values": {"recommendation_weights": {"availability": 2, "distance": 1, "price": 1}}},
                   headers=admin_h)
    assert r.status_code == 200 and r.json()["recommendation_weights"]["availability"] == 0.5
    bad = client.put("/api/admin/settings", json={"values": {"demand_thresholds": {"moderate": 80, "high": 70, "critical": 90}}},
                     headers=admin_h)
    assert bad.status_code == 422
    client.put("/api/admin/settings", json={"values": {"recommendation_weights": {"availability": 0.4, "distance": 0.35, "price": 0.25}}},
               headers=admin_h)


def test_mall_surge_redirects_to_alternatives(client, admin_h, fresh):
    """Regression: the isolated mall must be able to send overflow drivers to other facilities within the search radius,
    and the with-AI run must pay for any detour (extra distance is not free)."""
    r = client.post("/api/simulation/scenario", json={"scenario_type": "mall_surge", "seed": 42}, headers=admin_h).json()
    assert r["with_ai"]["parked"] >= r["without_ai"]["parked"]
    assert r["recommended_alternatives"], "overflow drivers should be guided to other facilities"
    assert r["with_ai"]["extra_distance_km"] > 0
    assert r["is_simulated"] is True
