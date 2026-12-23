"""Feature engineering shared by model training and live inference.

Training rows are built from a regular 15-minute occupancy grid; inference rows are built from the live
database state plus recent snapshots. Both go through the same formulas so that the features match
(verified by tests/test_ai.py::test_feature_parity).
"""
from __future__ import annotations

import math
from collections.abc import Callable
from datetime import datetime, timedelta

import numpy as np
import pandas as pd

from .dataset_generator import INTERVAL_MIN, TURNOVER, profile_rate

HORIZONS = [15, 30, 60]
SLOTS_PER_DAY = 24 * 60 // INTERVAL_MIN

FEATURES = [
    "location_code",
    "capacity",
    "occupied_now",
    "available_now",
    "occ_rate_now",
    "hour",
    "tod_sin",
    "tod_cos",
    "day_of_week",
    "is_weekend",
    "hist_rate_now",
    "hist_rate_15",
    "hist_rate_30",
    "hist_rate_60",
    "trend_15",
    "trend_60",
    "arrival_rate_1h",
    "departure_rate_1h",
    "hist_arrival_rate",
]
TARGETS = [f"target_rate_{h}" for h in HORIZONS]


def _slot(ts) -> int:
    return (ts.hour * 60 + ts.minute) // INTERVAL_MIN


def _daytype(ts) -> int:
    return int(ts.weekday() >= 5)


# ------------------------------------------------------------------------------------------------ profiles
def to_grid(history: pd.DataFrame) -> pd.DataFrame:
    """Resample irregular snapshots per location onto a regular 15-minute grid."""
    frames = []
    for loc_id, g in history.groupby("location_id"):
        g = g.sort_values("timestamp").set_index("timestamp")
        r = pd.DataFrame(
            {
                "occupied_count": g["occupied_count"].resample(f"{INTERVAL_MIN}min", label="right", closed="right").last(),
                "total_capacity": g["total_capacity"].resample(f"{INTERVAL_MIN}min", label="right", closed="right").last(),
                "arrivals": g["arrivals"].fillna(0).resample(f"{INTERVAL_MIN}min", label="right", closed="right").sum(),
                "departures": g["departures"].fillna(0).resample(f"{INTERVAL_MIN}min", label="right", closed="right").sum(),
            }
        )
        # Bridge short gaps only; long gaps stay NaN so lag features never span missing periods.
        r[["occupied_count", "total_capacity"]] = r[["occupied_count", "total_capacity"]].ffill(limit=2)
        r["location_id"] = loc_id
        frames.append(r.reset_index())
    out = pd.concat(frames, ignore_index=True)
    out["rate"] = (out["occupied_count"] / out["total_capacity"].clip(lower=1)).clip(0, 1)
    return out


def build_profile(grid: pd.DataFrame) -> dict:
    """Historical mean occupancy ratio and arrival rate per (location, daytype, 15-min slot)."""
    g = grid.copy()
    g["slot"] = (g["timestamp"].dt.hour * 60 + g["timestamp"].dt.minute) // INTERVAL_MIN
    g["daytype"] = (g["timestamp"].dt.day_of_week >= 5).astype(int)
    g["arr_rate"] = g["arrivals"] * (60 / INTERVAL_MIN) / g["total_capacity"].clip(lower=1)
    agg = g.groupby(["location_id", "daytype", "slot"]).agg(rate=("rate", "mean"), arr=("arr_rate", "mean"))
    profile: dict = {}
    for (loc, dt, slot), row in agg.iterrows():
        profile.setdefault(int(loc), {}).setdefault(int(dt), {})[int(slot)] = (float(row["rate"]), float(row["arr"]))
    return profile


class ProfileLookup:
    """Historical-pattern lookup with category-curve fallback for locations without history."""

    def __init__(self, profile: dict, location_id: int, category: str = "general"):
        self.p = profile.get(int(location_id)) or profile.get(str(location_id))
        self.category = category

    @property
    def has_history(self) -> bool:
        return bool(self.p)

    def _get(self, ts) -> tuple[float, float] | None:
        if not self.p:
            return None
        day = self.p.get(_daytype(ts)) or self.p.get(str(_daytype(ts)))
        if not day:
            return None
        return day.get(_slot(ts)) or day.get(str(_slot(ts)))

    def rate(self, ts) -> float:
        v = self._get(ts)
        return v[0] if v else profile_rate(self.category, ts)

    def arrival_rate(self, ts) -> float:
        v = self._get(ts)
        if v:
            return v[1]
        return profile_rate(self.category, ts) * TURNOVER.get(self.category, 0.08) * (60 / INTERVAL_MIN)


# ------------------------------------------------------------------------------------------------ training
def build_training_frame(grid: pd.DataFrame, profile: dict, location_codes: dict[int, int]) -> pd.DataFrame:
    frames = []
    for loc_id, g in grid.groupby("location_id"):
        # `grid` is a regular 15-minute grid (gaps are NaN rows), so shift-based lags are exact.
        g = g.sort_values("timestamp").reset_index(drop=True)
        lookup = ProfileLookup(profile, int(loc_id))
        ts = g["timestamp"]
        cap = g["total_capacity"].clip(lower=1)
        f = pd.DataFrame({"timestamp": ts, "location_id": loc_id})
        f["location_code"] = location_codes.get(int(loc_id), -1)
        f["capacity"] = cap
        f["occupied_now"] = g["occupied_count"]
        f["available_now"] = cap - g["occupied_count"]
        f["occ_rate_now"] = g["rate"]
        tod = ts.dt.hour * 60 + ts.dt.minute
        f["hour"] = ts.dt.hour
        f["tod_sin"] = np.sin(2 * math.pi * tod / 1440)
        f["tod_cos"] = np.cos(2 * math.pi * tod / 1440)
        f["day_of_week"] = ts.dt.day_of_week
        f["is_weekend"] = (ts.dt.day_of_week >= 5).astype(int)
        f["hist_rate_now"] = [lookup.rate(t) for t in ts]
        for h in HORIZONS:
            f[f"hist_rate_{h}"] = [lookup.rate(t + timedelta(minutes=h)) for t in ts]
        f["trend_15"] = g["rate"] - g["rate"].shift(1)
        f["trend_60"] = g["rate"] - g["rate"].shift(4)
        f["arrival_rate_1h"] = g["arrivals"].rolling(4).sum() / cap
        f["departure_rate_1h"] = g["departures"].rolling(4).sum() / cap
        f["hist_arrival_rate"] = [lookup.arrival_rate(t) for t in ts]
        for h in HORIZONS:
            f[f"target_rate_{h}"] = g["rate"].shift(-h // INTERVAL_MIN)
        frames.append(f)
    out = pd.concat(frames, ignore_index=True)
    return out.dropna(subset=FEATURES + TARGETS).reset_index(drop=True)


# ------------------------------------------------------------------------------------------------ inference
def inference_features(
    *,
    now: datetime,
    location_code: int,
    capacity: int,
    occupied_now: int,
    lookup: ProfileLookup,
    rate_15_ago: float | None,
    rate_60_ago: float | None,
    arrivals_1h: float | None,
    departures_1h: float | None,
) -> tuple[dict, dict]:
    """Return (feature dict, data-quality flags). Missing recent data falls back to historical patterns."""
    cap = max(int(capacity), 1)
    rate_now = min(max(occupied_now / cap, 0.0), 1.0)
    tod = now.hour * 60 + now.minute
    flags = {"recent_trend": rate_15_ago is not None, "recent_flows": arrivals_1h is not None}
    hist_arr = lookup.arrival_rate(now)
    feats = {
        "location_code": location_code,
        "capacity": cap,
        "occupied_now": occupied_now,
        "available_now": cap - occupied_now,
        "occ_rate_now": rate_now,
        "hour": now.hour,
        "tod_sin": math.sin(2 * math.pi * tod / 1440),
        "tod_cos": math.cos(2 * math.pi * tod / 1440),
        "day_of_week": now.weekday(),
        "is_weekend": int(now.weekday() >= 5),
        "hist_rate_now": lookup.rate(now),
        **{f"hist_rate_{h}": lookup.rate(now + timedelta(minutes=h)) for h in HORIZONS},
        "trend_15": rate_now - rate_15_ago if rate_15_ago is not None else 0.0,
        "trend_60": rate_now - rate_60_ago if rate_60_ago is not None else 0.0,
        "arrival_rate_1h": arrivals_1h / cap if arrivals_1h is not None else hist_arr,
        "departure_rate_1h": departures_1h / cap if departures_1h is not None else hist_arr,
        "hist_arrival_rate": hist_arr,
    }
    return feats, flags


def baseline_forecast(feats: dict) -> list[float]:
    """Seasonal-persistence baseline: current ratio shifted by the historical pattern change."""
    out = []
    for h in HORIZONS:
        v = feats["occ_rate_now"] + (feats[f"hist_rate_{h}"] - feats["hist_rate_now"])
        out.append(float(min(max(v, 0.0), 1.0)))
    return out


HistRateFn = Callable[[datetime], float]
