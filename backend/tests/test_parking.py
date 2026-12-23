def test_list_locations_and_availability(client):
    r = client.get("/api/parking/locations")
    assert r.status_code == 200
    data = r.json()
    assert data["total"] >= 5
    for loc in data["items"]:
        a = loc["availability"]
        assert a["available"] + a["occupied"] + a["reserved"] + a["disabled"] == a["total"] == loc["total_capacity"]
        assert 0 <= a["occupancy_pct"] <= 100
        assert a["demand_level"] in ("low", "moderate", "high", "critical")


def test_search_and_filters(client):
    r = client.get("/api/parking/locations", params={"q": "bus stand"}).json()
    assert [l["name"] for l in r["items"]] == ["Bus Stand Parking"]
    ev = client.get("/api/parking/locations", params={"ev": True}).json()["items"]
    assert ev and all(l["ev_charging"] and l["ev_charger_status"] == "operational" for l in ev)
    cheap = client.get("/api/parking/locations", params={"max_price": 40}).json()["items"]
    assert cheap and all(l["hourly_price"] <= 40 for l in cheap)
    bikes = client.get("/api/parking/locations", params={"vehicle_type": "bike"}).json()["items"]
    assert all("bike" in l["vehicle_types"] for l in bikes)
    assert "Racecourse Road Parking" not in [l["name"] for l in bikes]


def test_sorting_and_distance(client):
    params = {"lat": 13.0069, "lng": 76.0985}
    by_dist = client.get("/api/parking/locations", params={**params, "sort": "distance"}).json()["items"]
    d = [l["distance_km"] for l in by_dist]
    assert d == sorted(d)
    near = client.get("/api/parking/locations", params={**params, "max_distance": 1.5}).json()["items"]
    assert near and all(l["distance_km"] <= 1.5 for l in near)
    by_price = client.get("/api/parking/locations", params={"sort": "price"}).json()["items"]
    p = [l["hourly_price"] for l in by_price]
    assert p == sorted(p)
    by_score = client.get("/api/parking/locations", params={**params, "sort": "score"}).json()["items"]
    s = [l["recommendation_score"] for l in by_score if l["recommendation_score"] is not None]
    assert s == sorted(s, reverse=True) and s


def test_location_crud(client, admin_h, test_location):
    lid = test_location["id"]
    assert test_location["total_capacity"] == 7 and test_location["ev_slots"] == 1
    r = client.put(f"/api/parking/locations/{lid}", json={"hourly_price": 75, "total_capacity": 9}, headers=admin_h)
    assert r.status_code == 200 and r.json()["hourly_price"] == 75 and r.json()["total_capacity"] == 9
    r = client.put(f"/api/parking/locations/{lid}", json={"opening_time": "10:00", "closing_time": "09:00"}, headers=admin_h)
    assert r.status_code == 422
    r = client.get(f"/api/parking/locations/{lid}")
    assert r.status_code == 200 and "forecast" in r.json()
    assert client.get("/api/parking/locations/999999").status_code == 404


def test_capacity_cannot_drop_below_occupied(client, admin_h, test_location):
    lid = test_location["id"]
    slots = client.get(f"/api/parking/locations/{lid}/slots").json()
    for s in slots[:5]:
        assert client.put(f"/api/parking/slots/{s['id']}", json={"status": "occupied"}, headers=admin_h).status_code == 200
    r = client.put(f"/api/parking/locations/{lid}", json={"total_capacity": 3}, headers=admin_h)
    assert r.status_code == 409


def test_location_validation(client, admin_h):
    bad = {"name": "X", "address": "a", "latitude": 200, "longitude": 0, "hourly_price": -1, "bike_hourly_price": 1,
           "opening_time": "08:00", "closing_time": "20:00"}
    assert client.post("/api/parking/locations", json=bad, headers=admin_h).status_code == 422


def test_slot_management(client, admin_h, test_location):
    lid = test_location["id"]
    r = client.post(f"/api/parking/locations/{lid}/slots", json={"vehicle_type": "bike", "count": 2}, headers=admin_h)
    assert r.status_code == 201 and len(r.json()) == 2
    slot = r.json()[0]
    r = client.put(f"/api/parking/slots/{slot['id']}", json={"status": "disabled"}, headers=admin_h)
    assert r.status_code == 200 and r.json()["status"] == "disabled" and not r.json()["bookable"]
    hist = client.get(f"/api/parking/slots/{slot['id']}/history", headers=admin_h).json()
    assert hist["events"][0]["event_type"] == "slot_disabled"
    r = client.put(f"/api/parking/slots/{slot['id']}", json={"status": "reserved"}, headers=admin_h)
    assert r.status_code == 422  # reservations only through bookings
    bikes = client.get(f"/api/parking/locations/{lid}/slots", params={"vehicle_type": "bike"}).json()
    assert all(s["vehicle_type"] == "bike" for s in bikes)


def test_map_endpoints(client):
    m = client.get("/api/map/locations").json()
    assert len(m["locations"]) >= 5 and all("latitude" in l and "demand_level" in l for l in m["locations"])
    assert len(client.get("/api/map/destinations").json()["destinations"]) >= 5


def test_health(client):
    r = client.get("/api/health").json()
    assert r["status"] == "ok" and r["model"]["ready"] is True
