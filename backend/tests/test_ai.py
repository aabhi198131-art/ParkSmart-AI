from datetime import datetime, timedelta

import numpy as np
import pandas as pd
import pytest

from app.ai.dataset_generator import generate_dataset
from app.ai.features import FEATURES, ProfileLookup, build_profile, build_training_frame, inference_features, to_grid
from app.ai.savings import estimate_savings

FACS = [{"id": 1, "capacity": 20, "category": "business"}, {"id": 2, "capacity": 12, "category": "mall"}]


def test_dataset_generation_reproducible_and_bounded():
    end = datetime(2026, 3, 2, 12, 0)
    a = generate_dataset(FACS, end=end, days=7, seed=7)
    b = generate_dataset(FACS, end=end, days=7, seed=7)
    pd.testing.assert_frame_equal(a, b)
    assert len(a) == 2 * (7 * 96 + 1)
    assert (a["occupied_count"] >= 0).all() and (a["occupied_count"] <= a["total_capacity"]).all()
    assert (a["available_count"] == a["total_capacity"] - a["occupied_count"]).all()
    assert ((a["arrivals"] - a["departures"]) == a.groupby("location_id")["occupied_count"].diff().fillna(0)).all()
    assert set(a["source"]) == {"synthetic"}
    # business facility: weekday midday clearly busier than 3 AM
    biz = a[(a.location_id == 1) & (a.timestamp.dt.day_of_week < 5)]
    assert biz[biz.timestamp.dt.hour == 11]["occupied_count"].mean() > biz[biz.timestamp.dt.hour == 3]["occupied_count"].mean() + 8


def test_feature_parity_training_vs_inference():
    """The live-inference feature builder must reproduce the training features exactly."""
    hist = generate_dataset(FACS, end=datetime(2026, 3, 4, 18, 0), days=5, seed=3)
    grid = to_grid(hist)
    profile = build_profile(grid)
    frame = build_training_frame(grid, profile, {1: 0, 2: 1})
    row = frame[frame.location_id == 1].iloc[200]
    g = grid[grid.location_id == 1].set_index("timestamp")
    t = row["timestamp"]
    window = g.loc[t - timedelta(minutes=45): t]
    feats, flags = inference_features(
        now=t.to_pydatetime(), location_code=0, capacity=20, occupied_now=int(g.loc[t, "occupied_count"]),
        lookup=ProfileLookup(profile, 1), rate_15_ago=g.loc[t - timedelta(minutes=15), "rate"],
        rate_60_ago=g.loc[t - timedelta(minutes=60), "rate"], arrivals_1h=window["arrivals"].sum(),
        departures_1h=window["departures"].sum(),
    )
    for f in FEATURES:
        assert feats[f] == pytest.approx(row[f], abs=1e-9), f
    assert flags == {"recent_trend": True, "recent_flows": True}


def test_training_produces_evaluated_model(tmp_path):
    from app.ai.train_model import train

    hist = generate_dataset(FACS, end=datetime(2026, 3, 2), days=10, seed=1)
    meta = train(hist, model_dir=tmp_path)
    assert (tmp_path / "parking_rf.joblib").exists() and (tmp_path / "model_metadata.json").exists()
    for h in ("15min", "30min", "60min"):
        ev = meta["evaluation"][h]
        assert set(ev) == {"random_forest", "baseline_persistence", "baseline_seasonal"}
        assert ev["random_forest"]["mae_spaces"] >= 0
    assert meta["split"]["test_rows"] > 0 and meta["split"]["cutoff"] > meta["data"]["first_timestamp"]
    # held-out evaluation: the model should beat naive persistence at the 60-minute horizon
    assert meta["evaluation"]["60min"]["random_forest"]["mae_spaces"] < meta["evaluation"]["60min"]["baseline_persistence"]["mae_spaces"]


def test_insufficient_data_raises(tmp_path):
    from app.ai.train_model import InsufficientDataError, train

    with pytest.raises(InsufficientDataError):
        train(pd.DataFrame(columns=["location_id", "timestamp", "total_capacity", "occupied_count", "arrivals", "departures"]), model_dir=tmp_path)
    tiny = generate_dataset(FACS[:1], end=datetime(2026, 3, 2), days=1, seed=1)
    with pytest.raises(InsufficientDataError):
        train(tiny, model_dir=tmp_path)


def test_baseline_fallback_when_model_missing(client, db, tmp_path):
    from app.ai.prediction import Predictor
    from app.models import ParkingLocation
    import app.ai.prediction as P

    missing = Predictor(model_dir=tmp_path / "nothing")
    assert missing.load() is False and missing.load_error
    original = P.predictor
    P.predictor = missing
    try:
        fc = P.forecast_location(db, db.query(ParkingLocation).first())
        assert fc.method == "baseline_seasonal"
        assert "baseline" in fc.explanation()
    finally:
        P.predictor = original


def test_prediction_bounds_and_api(client, db):
    from app.models import ParkingLocation

    for loc in db.query(ParkingLocation).all():
        r = client.get(f"/api/ai/predict/{loc.id}")
        assert r.status_code == 200
        d = r.json()
        assert d["method"] == "random_forest" and d["is_estimate"] is True
        cap = d["current"]["capacity"]
        for h in d["horizons"]:
            assert 0 <= h["predicted_available"] <= cap
            assert h["predicted_occupied"] + h["predicted_available"] == cap
        assert d["trend"] in ("increasing", "decreasing", "stable") and d["explanation"]


def test_prediction_bounds_extreme_states(db):
    from app.ai.prediction import forecast_location
    from app.models import ParkingLocation

    loc = db.query(ParkingLocation).first()
    original = {s.id: s.status for s in loc.slots}
    try:
        for status in ("occupied", "available"):
            for s in loc.slots:
                s.status = status
            db.commit()
            fc = forecast_location(db, loc)
            for m in (15, 30, 60, 120):
                assert 0 <= fc.available_at(m) <= fc.capacity
    finally:
        for s in loc.slots:
            s.status = original[s.id]
        db.commit()


def test_prediction_history_recorded(client, db):
    from app.models import PredictionHistory

    client.get("/api/ai/predict/2")
    rows = db.query(PredictionHistory).filter_by(location_id=2).all()
    assert {r.prediction_horizon for r in rows} >= {15, 30, 60}


def test_new_location_without_history_uses_category_curve(client, test_location):
    d = client.get(f"/api/ai/predict/{test_location['id']}").json()
    assert d["data_quality"]["historical_pattern"].startswith("category curve")
    assert all(0 <= h["predicted_available"] <= d["current"]["capacity"] for h in d["horizons"])


def test_model_metrics_endpoint(client):
    m = client.get("/api/ai/model-metrics").json()
    assert m["ready"] and m["metadata"]["evaluation"]["60min"]["random_forest"]["r2"] is not None


def test_recommendation_ranking_and_explanations(client):
    r = client.get("/api/ai/recommend", params={"lat": 13.0069, "lng": 76.0985, "vehicle_type": "car"}).json()
    res = r["results"]
    assert res, r
    scores = [x["score"] for x in res]
    assert scores == sorted(scores, reverse=True)
    assert [x["rank"] for x in res] == list(range(1, len(res) + 1))
    assert sum(r["weights"].values()) == pytest.approx(1.0)
    for x in res:
        assert x["explanation"].startswith("This location is recommended")
        assert x["score"] == pytest.approx(sum(x["contributions"].values()), abs=0.2)
        assert 0 <= x["scores"]["availability"] <= 1 and 0 <= x["scores"]["distance"] <= 1


def test_recommendation_excludes_incompatible_and_closed(client, admin_h):
    bikes = client.get("/api/ai/recommend", params={"lat": 13.0083, "lng": 76.1027, "vehicle_type": "bike"}).json()
    assert "Racecourse Road Parking" not in [x["name"] for x in bikes["results"]]
    assert any(e["name"] == "Racecourse Road Parking" and "bike" in e["reason"] for e in bikes["excluded"])
    ev = client.get("/api/ai/recommend", params={"lat": 13.0083, "lng": 76.1027, "vehicle_type": "ev", "ev_required": True}).json()
    assert all(x["ev_charging"] for x in ev["results"])
    # closing a facility removes it from recommendations
    loc_id = next(x["location_id"] for x in client.get("/api/ai/recommend", params={"lat": 13.0069, "lng": 76.0985}).json()["results"])
    client.put(f"/api/parking/locations/{loc_id}", json={"status": "maintenance"}, headers=admin_h)
    try:
        after = client.get("/api/ai/recommend", params={"lat": 13.0069, "lng": 76.0985}).json()
        assert loc_id not in [x["location_id"] for x in after["results"]]
    finally:
        client.put(f"/api/parking/locations/{loc_id}", json={"status": "active"}, headers=admin_h)


def test_preference_changes_ranking(client):
    base = {"lat": 13.0069, "lng": 76.0985, "max_distance": 5}
    nearest = client.get("/api/ai/recommend", params={**base, "preference": "nearest"}).json()["results"]
    dists = [x["distance_km"] for x in nearest]
    assert nearest[0]["distance_km"] <= np.median(dists)
    cheapest = client.get("/api/ai/recommend", params={**base, "preference": "cheapest"}).json()["results"]
    assert cheapest[0]["hourly_price"] <= np.median([x["hourly_price"] for x in cheapest])


def test_arrival_intelligence(client):
    r = client.get("/api/ai/arrival", params={"location_id": 1, "travel_minutes": 25}).json()
    assert 0 <= r["probability_full"] <= 1 and r["risk_level"] in ("low", "medium", "high")
    assert r["expected_free_at_arrival"] >= 0 and r["is_estimate"] and r["explanation"]
    assert client.get("/api/ai/arrival", params={"location_id": 1}).status_code == 422


def test_demand_analytics_and_heatmap(client):
    d = client.get("/api/ai/demand-analytics").json()
    assert len(d["hourly_profile"]) == 24 and d["peak_hours"]["weekday"]
    assert d["data_sources"].get("synthetic", 0) > 0
    h = client.get("/api/ai/heatmap").json()
    levels = {"low", "moderate", "high", "critical"}
    for loc in h["locations"]:
        assert loc["demand_level"] in levels and loc["predicted_demand_level"] in levels
        th = h["thresholds"]
        expected = ("critical" if loc["occupancy_pct"] >= th["critical"] else "high" if loc["occupancy_pct"] >= th["high"]
                    else "moderate" if loc["occupancy_pct"] >= th["moderate"] else "low")
        if loc["status"] == "active":
            assert loc["demand_level"] == expected  # colour derived from backend occupancy, not random


def test_savings_formulas():
    s = estimate_savings(15, 5, 12, 10, 100, trips_per_month=10)
    assert s["per_trip"]["time_saved_min"] == 10
    assert s["per_trip"]["distance_avoided_km"] == pytest.approx(2.0)
    assert s["per_trip"]["fuel_saved_l"] == pytest.approx(0.2)
    assert s["per_trip"]["money_saved"] == pytest.approx(20.0)
    assert s["monthly"]["money_saved"] == pytest.approx(200.0)
    assert estimate_savings(3, 5, 12, 10, 100)["per_trip"]["time_saved_min"] == 0  # never negative
