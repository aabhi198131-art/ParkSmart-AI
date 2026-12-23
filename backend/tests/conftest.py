"""Test configuration: isolated temporary SQLite DB + temporary model directory (real data is never touched)."""
from __future__ import annotations

import os
import sys
import tempfile
from pathlib import Path

_TMP = Path(tempfile.mkdtemp(prefix="parksmart_test_"))
os.environ["PARKSMART_DATABASE_URL"] = f"sqlite:///{(_TMP / 'test.db').as_posix()}"
os.environ["PARKSMART_ENABLE_BACKGROUND_JOBS"] = "false"
os.environ["PARKSMART_AUTO_TRAIN_MODEL"] = "false"
os.environ["PARKSMART_HISTORY_DAYS"] = "14"
os.environ["PARKSMART_ENVIRONMENT"] = "demo"
os.environ["PARKSMART_SECRET_KEY"] = "test-secret-key-not-for-production"
os.environ["PARKSMART_GEOAPIFY_API_KEY"] = ""  # tests never call the real Geoapify API
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.ai import prediction  # noqa: E402
from app.ai.train_model import train_from_db  # noqa: E402
from app.database import SessionLocal, engine  # noqa: E402
from app.seed import reset_demo  # noqa: E402

MODEL_DIR = _TMP / "models"
prediction.predictor.model_dir = MODEL_DIR


@pytest.fixture(scope="session")
def client():
    from app.main import app

    with TestClient(app) as c:
        # Train a model on the seeded (synthetic) test history so API tests exercise the real ML path.
        db = SessionLocal()
        try:
            from app.ai import train_model

            train_model.train(train_model.load_history_from_db(db), model_dir=MODEL_DIR)
        finally:
            db.close()
        assert prediction.predictor.load()
        yield c


@pytest.fixture
def db():
    s = SessionLocal()
    try:
        yield s
    finally:
        s.close()


@pytest.fixture
def fresh(client):
    """Restore the deterministic demo dataset before a test."""
    from app.simulation.engine import engine as sim

    sim.stop()
    reset_demo(engine, SessionLocal)
    sim.rng.seed(42)
    yield


def _login(client, email, password):
    r = client.post("/api/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture
def admin_h(client):
    return _login(client, "admin@parksmart.ai", "Admin@123")


@pytest.fixture
def driver_h(client):
    return _login(client, "driver@parksmart.ai", "Driver@123")


@pytest.fixture
def driver2_h(client):
    return _login(client, "rahul@parksmart.ai", "Driver@123")


@pytest.fixture
def test_location(client, admin_h):
    """A 24-hour facility with 4 car, 2 bike and 1 EV slot created through the admin API."""
    import uuid

    payload = {
        "name": f"Test Facility {uuid.uuid4().hex[:6]}", "address": "Test address, Hassan", "city": "Hassan",
        "latitude": 13.007, "longitude": 76.099, "hourly_price": 50, "bike_hourly_price": 20,
        "opening_time": "00:00", "closing_time": "23:59", "ev_charging": True, "car_slots": 4, "bike_slots": 2, "ev_slots": 1,
    }
    r = client.post("/api/parking/locations", json=payload, headers=admin_h)
    assert r.status_code == 201, r.text
    loc = r.json()
    yield loc
    client.delete(f"/api/parking/locations/{loc['id']}?force=true", headers=admin_h)


__all__ = ["train_from_db"]
