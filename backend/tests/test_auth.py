import uuid


def test_register_login_me(client):
    email = f"new_{uuid.uuid4().hex[:8]}@example.com"
    r = client.post("/api/auth/register", json={"full_name": "New Driver", "email": email, "password": "Secret123"})
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["user"]["role"] == "driver" and body["access_token"]
    r = client.post("/api/auth/login", json={"email": email.upper(), "password": "Secret123"})
    assert r.status_code == 200
    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {r.json()['access_token']}"})
    assert me.status_code == 200 and me.json()["email"] == email


def test_register_duplicate_email(client):
    r = client.post("/api/auth/register", json={"full_name": "Dup", "email": "driver@parksmart.ai", "password": "Secret123"})
    assert r.status_code == 409


def test_register_validation(client):
    r = client.post("/api/auth/register", json={"full_name": "W", "email": "bad", "password": "short"})
    assert r.status_code == 422
    assert "detail" in r.json() and r.json()["errors"]
    r = client.post("/api/auth/register", json={"full_name": "Weak Pw", "email": "weak@example.com", "password": "onlyletters"})
    assert r.status_code == 422


def test_invalid_credentials(client):
    assert client.post("/api/auth/login", json={"email": "driver@parksmart.ai", "password": "wrong-pass1"}).status_code == 401
    assert client.post("/api/auth/login", json={"email": "nobody@parksmart.ai", "password": "Driver@123"}).status_code == 401


def test_passwords_are_hashed(db):
    from app.models import User

    u = db.query(User).filter_by(email="driver@parksmart.ai").first()
    assert u.password_hash != "Driver@123" and u.password_hash.startswith("$2")


def test_role_permissions(client, driver_h, admin_h):
    assert client.get("/api/admin/overview").status_code == 401
    assert client.get("/api/admin/overview", headers=driver_h).status_code == 403
    assert client.get("/api/admin/overview", headers=admin_h).status_code == 200
    assert client.post("/api/parking/locations", json={}, headers=driver_h).status_code in (403, 422)
    assert client.post("/api/simulation/event", json={"event_type": "vehicle_entry"}, headers=driver_h).status_code == 403
    assert client.get("/api/users", headers=driver_h).status_code == 403
    assert client.get("/api/auth/me", headers={"Authorization": "Bearer garbage"}).status_code == 401


def test_vehicles_crud(client, driver_h):
    num = f"KA 01 T {uuid.uuid4().int % 10000:04d}"
    r = client.post("/api/users/me/vehicles", json={"vehicle_type": "car", "vehicle_number": num}, headers=driver_h)
    assert r.status_code == 201
    vid = r.json()["id"]
    assert client.post("/api/users/me/vehicles", json={"vehicle_type": "car", "vehicle_number": num}, headers=driver_h).status_code == 409
    assert any(v["id"] == vid for v in client.get("/api/users/me/vehicles", headers=driver_h).json())
    assert client.delete(f"/api/users/me/vehicles/{vid}", headers=driver_h).status_code == 204
