"""Reproducible SYNTHETIC parking-occupancy dataset generator.

Generates 15-minute occupancy snapshots for each facility over several weeks using category-specific
weekday/weekend demand curves, day-level variation, autocorrelated noise, special "event days",
and vehicle arrival/departure flows. All output is clearly labelled synthetic demonstration data.
"""
from __future__ import annotations

from datetime import datetime, timedelta

import numpy as np
import pandas as pd

INTERVAL_MIN = 15

# Hourly mean occupancy ratios (index = hour 0..23).
PROFILES: dict[str, dict[str, list[float]]] = {
    "business": {
        "weekday": [.05, .04, .04, .04, .04, .05, .08, .18, .38, .66, .84, .9, .88, .84, .9, .89, .83, .7, .5, .3, .18, .1, .07, .05],
        "weekend": [.04, .03, .03, .03, .03, .03, .05, .08, .12, .2, .28, .34, .36, .35, .33, .3, .27, .24, .2, .16, .12, .08, .06, .04],
    },
    "mall": {
        "weekday": [.02, .02, .02, .02, .02, .02, .02, .03, .06, .1, .16, .26, .4, .5, .46, .45, .5, .6, .74, .84, .82, .64, .4, .15],
        "weekend": [.03, .02, .02, .02, .02, .02, .02, .04, .08, .16, .3, .45, .62, .76, .8, .85, .88, .92, .95, .96, .92, .74, .45, .18],
    },
    "commuter": {
        "weekday": [.06, .05, .05, .05, .05, .07, .14, .38, .72, .9, .94, .93, .92, .92, .92, .91, .88, .78, .58, .4, .26, .16, .1, .07],
        "weekend": [.05, .04, .04, .04, .04, .05, .07, .12, .2, .3, .38, .42, .44, .44, .43, .42, .4, .37, .33, .27, .2, .13, .08, .06],
    },
    "station": {
        "weekday": [.35, .32, .3, .3, .32, .38, .5, .68, .8, .78, .7, .66, .64, .64, .66, .7, .76, .84, .88, .84, .74, .62, .5, .4],
        "weekend": [.4, .36, .34, .34, .36, .4, .5, .62, .72, .76, .76, .74, .72, .72, .74, .78, .84, .9, .92, .88, .78, .66, .54, .44],
    },
    "retail": {
        "weekday": [.02, .02, .02, .02, .02, .02, .02, .03, .08, .14, .22, .38, .52, .58, .58, .62, .7, .8, .88, .9, .8, .55, .26, .06],
        "weekend": [.02, .02, .02, .02, .02, .02, .02, .04, .1, .2, .36, .55, .72, .8, .84, .88, .92, .95, .97, .96, .88, .62, .3, .08],
    },
}
PROFILES["general"] = PROFILES["retail"]

# Average share of parked vehicles that leave per 15 minutes (turnover).
TURNOVER = {"business": 0.03, "mall": 0.11, "commuter": 0.025, "station": 0.08, "retail": 0.13, "general": 0.08}


def profile_rate(category: str, ts: datetime | pd.Timestamp, scale: float = 1.0) -> float:
    """Expected occupancy ratio for a category at a timestamp (linear interpolation between hours)."""
    prof = PROFILES.get(category, PROFILES["general"])
    curve = prof["weekend" if ts.weekday() >= 5 else "weekday"]
    minute = ts.hour * 60 + ts.minute
    xs = np.arange(0, 24 * 60 + 1, 60)
    ys = np.array(curve + [curve[0]])
    return float(np.clip(np.interp(minute, xs, ys) * scale, 0, 1))


def generate_dataset(
    facilities: list[dict],
    end: datetime | None = None,
    days: int = 42,
    seed: int = 42,
) -> pd.DataFrame:
    """Return a DataFrame with columns:
    location_id, timestamp, total_capacity, occupied_count, available_count, arrivals, departures, source.

    `facilities` items need: id, capacity, category and optional scale.
    """
    rng = np.random.default_rng(seed)
    end = (end or datetime.now()).replace(second=0, microsecond=0)
    end = end - timedelta(minutes=end.minute % INTERVAL_MIN)
    start = end - timedelta(days=days)
    stamps = pd.date_range(start, end, freq=f"{INTERVAL_MIN}min")
    minutes = np.asarray(stamps.hour * 60 + stamps.minute)
    weekend = np.asarray(stamps.day_of_week) >= 5
    friday = np.asarray(stamps.day_of_week) == 4
    day_index = np.asarray((stamps - stamps[0].normalize()).days)
    n_days = int(day_index.max()) + 1

    frames = []
    for fac in facilities:
        cap = int(fac["capacity"])
        cat = fac.get("category", "general")
        prof = PROFILES.get(cat, PROFILES["general"])
        scale = float(fac.get("scale", 1.0))
        xs = np.arange(0, 24 * 60 + 1, 60)
        wd = np.interp(minutes, xs, prof["weekday"] + [prof["weekday"][0]])
        we = np.interp(minutes, xs, prof["weekend"] + [prof["weekend"][0]])
        base = np.where(weekend, we, wd) * scale

        # Day-level demand variation and a few "event days" with an afternoon/evening boost.
        day_factor = rng.normal(1.0, 0.07, n_days)
        event_days = rng.choice(n_days, size=max(1, n_days // 14), replace=False)
        boost = np.ones(n_days)
        boost[event_days] = rng.uniform(1.12, 1.25, len(event_days))
        is_evening = (minutes >= 15 * 60) & (minutes <= 22 * 60)
        mult = day_factor[day_index] * np.where(is_evening, boost[day_index], 1.0)
        if cat in ("mall", "retail", "station"):
            mult = mult * np.where(friday & is_evening, 1.08, 1.0)

        # AR(1) autocorrelated noise.
        noise = np.zeros(len(stamps))
        eps = rng.normal(0, 0.035, len(stamps))
        for i in range(1, len(stamps)):
            noise[i] = 0.85 * noise[i - 1] + eps[i]

        rate = np.clip(base * mult + noise, 0.0, 1.0)
        occupied = np.rint(rate * cap).astype(int)

        net = np.diff(occupied, prepend=occupied[0])
        prev = np.concatenate([[occupied[0]], occupied[:-1]])
        churn = np.minimum(rng.poisson(prev * TURNOVER.get(cat, 0.08)), prev)
        arrivals = np.maximum(net, 0) + churn
        departures = np.maximum(-net, 0) + churn

        frames.append(
            pd.DataFrame(
                {
                    "location_id": fac["id"],
                    "timestamp": stamps,
                    "total_capacity": cap,
                    "occupied_count": occupied,
                    "available_count": cap - occupied,
                    "arrivals": arrivals,
                    "departures": departures,
                    "source": "synthetic",
                }
            )
        )
    return pd.concat(frames, ignore_index=True)


if __name__ == "__main__":  # pragma: no cover - manual export helper
    from pathlib import Path

    from ..demo_data import DEMO_FACILITIES

    facs = [
        {"id": i + 1, "capacity": f["car"] + f["bike"] + f["ev"], "category": f["category"], "scale": f["scale"]}
        for i, f in enumerate(DEMO_FACILITIES)
    ]
    out = Path(__file__).parent / "data" / "parking_history_synthetic.csv"
    out.parent.mkdir(exist_ok=True)
    df = generate_dataset(facs)
    df.to_csv(out, index=False)
    print(f"Wrote {len(df)} SYNTHETIC rows to {out}")
