"""Training pipeline: history -> 15-min grid -> features -> time-aware split -> RandomForest -> evaluation -> persist.

Run:  python -m scripts.train_model   (from the backend/ folder)
"""
from __future__ import annotations

import json
import logging
import time as _time
from datetime import datetime
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score

from ..config import MODEL_DIR
from .features import FEATURES, HORIZONS, TARGETS, build_profile, build_training_frame, to_grid

log = logging.getLogger("parksmart.ai.train")

MODEL_PATH = MODEL_DIR / "parking_rf.joblib"
META_PATH = MODEL_DIR / "model_metadata.json"
MIN_TRAINING_ROWS = 500
RF_PARAMS = {"n_estimators": 120, "max_depth": 16, "min_samples_leaf": 6, "random_state": 42, "n_jobs": -1}


class InsufficientDataError(RuntimeError):
    pass


def load_history_from_db(db) -> pd.DataFrame:
    from ..models import ParkingHistory

    rows = db.query(
        ParkingHistory.location_id,
        ParkingHistory.timestamp,
        ParkingHistory.total_capacity,
        ParkingHistory.occupied_count,
        ParkingHistory.arrivals,
        ParkingHistory.departures,
    ).all()
    df = pd.DataFrame(rows, columns=["location_id", "timestamp", "total_capacity", "occupied_count", "arrivals", "departures"])
    if not df.empty:
        df["timestamp"] = pd.to_datetime(df["timestamp"])
    return df


def _metrics(y_true_rate, y_pred_rate, capacity) -> dict:
    yt = y_true_rate * capacity
    yp = y_pred_rate * capacity
    return {
        "mae_spaces": round(float(mean_absolute_error(yt, yp)), 3),
        "rmse_spaces": round(float(np.sqrt(mean_squared_error(yt, yp))), 3),
        "r2": round(float(r2_score(yt, yp)), 4),
        "mae_pct_points": round(float(mean_absolute_error(y_true_rate, y_pred_rate) * 100), 2),
        "rmse_pct_points": round(float(np.sqrt(mean_squared_error(y_true_rate, y_pred_rate)) * 100), 2),
    }


def train(history: pd.DataFrame, model_dir: Path = MODEL_DIR, test_fraction: float = 0.2) -> dict:
    t0 = _time.time()
    if history.empty:
        raise InsufficientDataError("No parking history available for training")
    grid = to_grid(history)
    location_ids = sorted(int(x) for x in grid["location_id"].unique())
    codes = {loc: i for i, loc in enumerate(location_ids)}

    # ---- time-aware split: the most recent `test_fraction` of time is held out --------------------
    stamps = np.sort(grid["timestamp"].unique())
    cutoff = pd.Timestamp(stamps[int(len(stamps) * (1 - test_fraction))])
    train_grid = grid[grid["timestamp"] < cutoff]
    profile_train = build_profile(train_grid)  # profile from TRAIN period only -> no leakage into test
    frame = build_training_frame(grid, profile_train, codes)
    tr = frame[frame["timestamp"] < cutoff]
    te = frame[frame["timestamp"] >= cutoff]
    if len(tr) < MIN_TRAINING_ROWS or len(te) < 50:
        raise InsufficientDataError(f"Not enough history to train (train={len(tr)}, test={len(te)})")

    model = RandomForestRegressor(**RF_PARAMS)
    model.fit(tr[FEATURES], tr[TARGETS])
    pred = np.clip(model.predict(te[FEATURES]), 0, 1)

    cap = te["capacity"].to_numpy()
    evaluation = {}
    for i, h in enumerate(HORIZONS):
        y = te[TARGETS[i]].to_numpy()
        persistence = te["occ_rate_now"].to_numpy()
        seasonal = np.clip(te["occ_rate_now"] + te[f"hist_rate_{h}"] - te["hist_rate_now"], 0, 1).to_numpy()
        evaluation[f"{h}min"] = {
            "random_forest": _metrics(y, pred[:, i], cap),
            "baseline_persistence": _metrics(y, persistence, cap),
            "baseline_seasonal": _metrics(y, seasonal, cap),
        }

    # ---- refit on the full history for deployment (same configuration that was evaluated) -------------
    profile_full = build_profile(grid)
    full_frame = build_training_frame(grid, profile_full, codes)
    final = RandomForestRegressor(**RF_PARAMS)
    final.fit(full_frame[FEATURES], full_frame[TARGETS])

    trained_at = datetime.now().replace(microsecond=0)
    version = f"rf-{trained_at:%Y%m%d-%H%M%S}"
    importances = sorted(
        ({"feature": f, "importance": round(float(v), 4)} for f, v in zip(FEATURES, final.feature_importances_)),
        key=lambda d: -d["importance"],
    )
    meta = {
        "model_version": version,
        "algorithm": "RandomForestRegressor (multi-output: occupancy ratio at +15/+30/+60 min)",
        "trained_at": trained_at.isoformat(),
        "training_seconds": round(_time.time() - t0, 1),
        "hyperparameters": RF_PARAMS,
        "features": FEATURES,
        "horizons_min": HORIZONS,
        "target": "Future occupancy ratio, converted to occupied spaces = ratio x capacity (bounded to [0, capacity])",
        "split": {
            "method": "time-aware hold-out (most recent period used for testing)",
            "cutoff": cutoff.isoformat(),
            "train_rows": int(len(tr)),
            "test_rows": int(len(te)),
            "final_fit_rows": int(len(full_frame)),
        },
        "data": {
            "history_rows": int(len(history)),
            "locations": len(location_ids),
            "first_timestamp": str(grid["timestamp"].min()),
            "last_timestamp": str(grid["timestamp"].max()),
            "note": "Demo history is SYNTHETIC (generated by app/ai/dataset_generator.py) plus any live snapshots.",
        },
        "evaluation": evaluation,
        "feature_importances": importances,
    }

    model_dir.mkdir(parents=True, exist_ok=True)
    joblib.dump(
        {"model": final, "profile": profile_full, "location_codes": codes, "features": FEATURES, "version": version},
        model_dir / MODEL_PATH.name,
        compress=3,
    )
    (model_dir / META_PATH.name).write_text(json.dumps(meta, indent=2))
    log.info("Trained %s in %.1fs (test MAE@60=%.2f spaces)", version, meta["training_seconds"],
             evaluation["60min"]["random_forest"]["mae_spaces"])
    return meta


def train_from_db(db) -> dict:
    return train(load_history_from_db(db))
