"""WHAT-IF PARKING SIMULATOR (sandboxed – does not change live data unless apply_to_live is requested).

Model (agent-based, deterministic seed):
* "True" free spaces per facility over the next hour = ML-predicted free spaces at +60 min plus a random
  prediction error drawn from the model's RMSE, then modified by the scenario.
* WITHOUT ParkSmart AI: each driver heads to the facility nearest to their destination. If it is closed or
  full they circle (3 min) and drive on to the next-nearest facility; after 4 failed attempts they give up.
* WITH ParkSmart AI: each driver is guided to the best-scoring facility using PREDICTED availability that is
  decremented as guidance is issued. If the prediction was wrong and the facility is actually full, the driver
  is re-routed (a failed attempt) – so prediction error is accounted for, not hidden.
Outputs are SIMULATED estimates, not measured real-world improvements.
"""
from __future__ import annotations

import json
import math
import random

from fastapi import HTTPException
from sqlalchemy.orm import Session

from ..ai.dataset_generator import PROFILES
from ..ai.features import ProfileLookup
from ..ai.prediction import forecast_location, predictor
from ..demo_data import DEMO_CITY, DEMO_EVENT_VENUE, DEMO_LANDMARKS
from ..models import LOC_ACTIVE, ParkingLocation, SimulationScenario, now as _now
from ..schemas import ScenarioIn
from ..services.availability_service import availability_map, haversine_km

SCENARIOS = {
    "mall_surge": {"name": "Shopping mall demand surge", "description": "A shopping mall suddenly sees many more drivers looking for parking."},
    "public_event": {"name": "Public event (+50% demand)", "description": "A public event near the stadium increases parking demand in the area."},
    "facility_closure": {"name": "Facility temporarily unavailable", "description": "A parking facility closes; its usual drivers must find alternatives."},
    "vehicles_leave": {"name": "Several vehicles leave", "description": "A group of vehicles departs a facility, freeing capacity."},
    "peak_hour_multi": {"name": "Multi-location peak hour", "description": "Several facilities hit their historical peak occupancy at once."},
    "search_crowding": {"name": "Search crowding", "description": "A large number of drivers search for parking in the same area at the same time."},
}
CIRCLE_MIN = 3.0
CITY_SPEED_KMH = 15.0
ROAD = 1.3
FUEL_L_PER_KM = 0.09
MAX_ATTEMPTS = 4
SEARCH_RADIUS_KM = 5.0  # matches the default max_search_distance_km setting


def _pick(locs, location_id, category=None):
    if location_id:
        loc = next((l for l in locs if l.id == location_id), None)
        if loc is None:
            raise HTTPException(404, "Parking location not found")
        return loc
    if category:
        for l in locs:
            if l.category == category:
                return l
    return locs[0]


def _jitter(rng, lat, lng, meters=350):
    r = meters / 111_000 * math.sqrt(rng.random())
    a = rng.random() * 2 * math.pi
    return lat + r * math.cos(a), lng + r * math.sin(a) / math.cos(math.radians(lat))


def run_scenario(db: Session, p: ScenarioIn) -> dict:
    seed = p.seed if p.seed is not None else 42
    rng = random.Random(seed)
    locs = db.query(ParkingLocation).order_by(ParkingLocation.id).all()
    if not locs:
        raise HTTPException(409, "No parking locations configured")
    avail = availability_map(db, [l.id for l in locs])
    now = _now()

    state = {}
    for loc in locs:
        av = avail[loc.id]
        fc = forecast_location(db, loc, with_recent=False)
        pred60 = fc.available_at(60)
        sigma = fc.sigma_spaces(60)
        open_ = loc.status == LOC_ACTIVE
        state[loc.id] = {
            "loc": loc,
            "capacity": max(av["total"] - av["disabled"], 0),
            "initial_free": av["available"] if open_ else 0,
            "initial_occupancy_pct": av["occupancy_pct"],
            "predicted_free": pred60 if open_ else 0,
            "true_free": max(0, round(pred60 + rng.gauss(0, sigma))) if open_ else 0,
            "open": open_,
            "hourly_arrivals": ProfileLookup(predictor.profile(), loc.id, loc.category).arrival_rate(now) * max(av["total"], 1),
            "demand_drivers": 0,
        }

    # ---------------------------------------------------------------- scenario setup
    t = p.scenario_type
    hotspots: list[tuple[float, float]] = []
    target = None
    assumptions: list[str] = []
    if t == "mall_surge":
        target = _pick(locs, p.location_id, "mall")
        drivers = p.drivers or 40
        hotspots = [(target.latitude, target.longitude)]
        assumptions.append(f"{drivers} extra drivers head to {target.name} within the next hour.")
    elif t == "public_event":
        pct = p.demand_increase_pct if p.demand_increase_pct is not None else 50
        if p.location_id:
            target = _pick(locs, p.location_id)
            venue = (target.latitude, target.longitude)
        else:
            lm = next((l for l in DEMO_LANDMARKS if l["name"] == DEMO_EVENT_VENUE), None)
            venue = (lm["latitude"], lm["longitude"]) if lm else (DEMO_CITY["latitude"], DEMO_CITY["longitude"])
        nearby = [s for s in state.values() if haversine_km(*venue, s["loc"].latitude, s["loc"].longitude) <= 2.0]
        base = sum(s["hourly_arrivals"] for s in nearby)
        drivers = p.drivers or max(20, round(base * (1 + pct / 100)))
        hotspots = [venue]
        assumptions.append(f"Normal hourly arrivals near the venue ≈ {base:.0f}; the event raises demand by {pct:.0f}% → {drivers} drivers.")
    elif t == "facility_closure":
        target = _pick(locs, p.location_id)
        s = state[target.id]
        s["open"], s["true_free"], s["predicted_free"] = False, 0, 0
        drivers = p.drivers or max(15, round(s["hourly_arrivals"] * 1.5))
        hotspots = [(target.latitude, target.longitude)]
        assumptions.append(f"{target.name} becomes unavailable; {drivers} drivers who would normally use it need alternatives.")
    elif t == "vehicles_leave":
        target = _pick(locs, p.location_id)
        s = state[target.id]
        k = p.vehicles_leaving or 8
        freed = min(k, s["capacity"] - s["true_free"])
        s["true_free"] += freed
        s["predicted_free"] = min(s["capacity"], s["predicted_free"] + freed)
        drivers = p.drivers or 25
        hotspots = [(target.latitude, target.longitude)]
        assumptions.append(f"{freed} vehicles leave {target.name}; {drivers} drivers then search nearby.")
    elif t == "peak_hour_multi":
        for s in state.values():
            if not s["open"]:
                continue
            prof = PROFILES.get(s["loc"].category, PROFILES["general"])
            peak = max(max(prof["weekday"]), max(prof["weekend"]))
            free_at_peak = max(0, round(s["capacity"] * (1 - peak)))
            s["true_free"] = min(s["true_free"], free_at_peak + rng.randint(0, 1))
            s["predicted_free"] = min(s["predicted_free"], free_at_peak)
        busiest = sorted(state.values(), key=lambda s: -s["initial_occupancy_pct"])[:3]
        hotspots = [(s["loc"].latitude, s["loc"].longitude) for s in busiest]
        drivers = p.drivers or 60
        assumptions.append(f"All facilities are set to their historical peak occupancy; {drivers} drivers spread over 3 busy areas.")
    elif t == "search_crowding":
        target = _pick(locs, p.location_id)
        drivers = p.drivers or 120
        hotspots = [(target.latitude, target.longitude)]
        assumptions.append(f"{drivers} drivers search near {target.name} within the same 15 minutes.")
    else:  # pragma: no cover - validated by schema
        raise HTTPException(422, "Unknown scenario")
    if p.demand_increase_pct and t not in ("public_event",):
        drivers = round(drivers * (1 + p.demand_increase_pct / 100))
        assumptions.append(f"Demand increased by a further {p.demand_increase_pct:.0f}%.")

    trips = []
    for i in range(drivers):
        lat, lng = _jitter(rng, *hotspots[i % len(hotspots)])
        trips.append((lat, lng))
        for s in state.values():
            if haversine_km(lat, lng, s["loc"].latitude, s["loc"].longitude) <= 1.0:
                s["demand_drivers"] += 1
                break

    without = _simulate_without(state, trips)
    with_ai = _simulate_with(state, trips)

    rows = []
    for s in state.values():
        lid = s["loc"].id
        cap = max(s["capacity"], 1)
        rows.append(
            {
                "location_id": lid,
                "name": s["loc"].name,
                "open": s["open"],
                "initial_occupancy_pct": s["initial_occupancy_pct"],
                "initial_free": s["initial_free"],
                "predicted_free_60": s["predicted_free"],
                "simulated_free_60": s["true_free"],
                "demand_drivers_nearby": s["demand_drivers"],
                "parked_without_ai": without["per_location"].get(lid, 0),
                "parked_with_ai": with_ai["per_location"].get(lid, 0),
                "occupancy_after_without_pct": round((s["capacity"] - s["true_free"] + without["per_location"].get(lid, 0)) / cap * 100, 1),
                "occupancy_after_with_pct": round((s["capacity"] - s["true_free"] + with_ai["per_location"].get(lid, 0)) / cap * 100, 1),
            }
        )
    total_free = sum(s["true_free"] for s in state.values() if s["open"])
    alternatives = sorted(
        (r for r in rows if r["parked_with_ai"] > 0 and (target is None or r["location_id"] != target.id)),
        key=lambda r: -r["parked_with_ai"],
    )[:3]
    # Only spaces within the search radius of at least one driver can absorb this demand.
    reachable = {s["loc"].id for lat, lng in trips for s in _nearby(state, lat, lng)}
    reachable_free = sum(s["true_free"] for k, s in state.items() if s["open"] and k in reachable)
    shortage = max(0, drivers - reachable_free)
    for m in (without, with_ai):
        m.pop("per_location")
    impact = _impact_text(without, with_ai, drivers, shortage)
    result = {
        "scenario_type": t,
        "scenario_name": SCENARIOS[t]["name"],
        "description": SCENARIOS[t]["description"],
        "seed": seed,
        "drivers": drivers,
        "target_location": {"id": target.id, "name": target.name} if target else None,
        "assumptions": assumptions + [
            f"Circling a full facility costs {CIRCLE_MIN:g} min; driving between facilities at {CITY_SPEED_KMH:g} km/h (road factor {ROAD}).",
            f"Drivers give up after {MAX_ATTEMPTS} failed attempts (without AI). Fuel ≈ {FUEL_L_PER_KM} L/km while searching.",
            "Actual availability includes random prediction error, so AI guidance can also fail.",
        ],
        "initial_total_free": sum(s["initial_free"] for s in state.values()),
        "simulated_total_free_60": total_free,
        "reachable_free_60": reachable_free,
        "search_radius_km": SEARCH_RADIUS_KM,
        "estimated_shortage": shortage,
        "without_ai": without,
        "with_ai": with_ai,
        "locations": rows,
        "recommended_alternatives": [{"location_id": r["location_id"], "name": r["name"], "drivers_guided": r["parked_with_ai"]} for r in alternatives],
        "expected_impact": impact,
        "is_simulated": True,
        "disclaimer": "Simulated outcome from a simplified driver model – not a measured real-world improvement.",
        "generated_at": now.isoformat(),
    }
    db.add(SimulationScenario(scenario_name=result["scenario_name"], scenario_type=t,
                              parameters=p.model_dump_json(), result=json.dumps(result)))
    db.commit()
    return result


def _nearby(state, lat, lng):
    return sorted(
        (s for s in state.values() if haversine_km(lat, lng, s["loc"].latitude, s["loc"].longitude) <= SEARCH_RADIUS_KM),
        key=lambda s: haversine_km(lat, lng, s["loc"].latitude, s["loc"].longitude),
    )


def _metrics(parked, failed, search_min, km, per_loc, n, unparked) -> dict:
    return {
        "drivers": n,
        "parked": parked,
        "unparked": unparked,
        "failed_attempts": failed,
        "avg_search_time_min": round(search_min / n, 2) if n else 0,
        "total_search_time_h": round(search_min / 60, 1),
        "extra_distance_km": round(km, 1),
        "estimated_fuel_l": round(km * FUEL_L_PER_KM, 2),
        "success_rate_pct": round(parked / n * 100, 1) if n else 0,
        "per_location": per_loc,
    }


def _simulate_without(state, trips) -> dict:
    free = {k: s["true_free"] for k, s in state.items()}
    per, parked, failed, unparked, search, km = {}, 0, 0, 0, 0.0, 0.0
    for lat, lng in trips:
        options = _nearby(state, lat, lng)
        pos = (lat, lng)
        attempts, done, t = 0, False, 1.0  # 1 min to find the bay inside a facility
        for i, s in enumerate(options[:MAX_ATTEMPTS]):
            if i > 0:
                d = haversine_km(*pos, s["loc"].latitude, s["loc"].longitude) * ROAD
                km += d
                t += d / CITY_SPEED_KMH * 60
            pos = (s["loc"].latitude, s["loc"].longitude)
            if s["open"] and free[s["loc"].id] > 0:
                free[s["loc"].id] -= 1
                per[s["loc"].id] = per.get(s["loc"].id, 0) + 1
                done = True
                break
            attempts += 1
            t += CIRCLE_MIN
            km += CIRCLE_MIN / 60 * CITY_SPEED_KMH * 0.6
        failed += attempts
        search += t
        if done:
            parked += 1
        else:
            unparked += 1
    return _metrics(parked, failed, search, km, per, len(trips), unparked)


def _simulate_with(state, trips) -> dict:
    true_free = {k: s["true_free"] for k, s in state.items()}
    pred_free = {k: s["predicted_free"] for k, s in state.items()}
    per, parked, failed, unparked, search, km = {}, 0, 0, 0, 0.0, 0.0
    for lat, lng in trips:
        tried: set[int] = set()
        pos = None
        t, done = 0.5, False  # bay is known in advance
        for _ in range(MAX_ATTEMPTS):
            untried = [s for s in _nearby(state, lat, lng) if s["open"] and s["loc"].id not in tried]
            options = [s for s in untried if pred_free[s["loc"].id] > 0]
            if options:
                best = max(
                    options,
                    key=lambda s: 0.4 * min(1, pred_free[s["loc"].id] / 10)
                    + 0.35 * (1 - haversine_km(lat, lng, s["loc"].latitude, s["loc"].longitude) / SEARCH_RADIUS_KM)
                    + 0.25 * (1 - s["loc"].hourly_price / 100),
                )
            elif untried:
                # Everything nearby is predicted full: the driver does not give up because of the app,
                # but searches the nearest untried facilities, like a driver without guidance.
                best = untried[0]
            else:
                break
            lid = best["loc"].id
            if pos is None:
                # Detour vs. simply driving to the nearest facility (the no-AI driver's first choice) is charged,
                # so recommending a farther facility is not free.
                nearest = _nearby(state, lat, lng)[0]
                d = max(0.0, haversine_km(lat, lng, best["loc"].latitude, best["loc"].longitude)
                        - haversine_km(lat, lng, nearest["loc"].latitude, nearest["loc"].longitude)) * ROAD
                km += d
                t += d / CITY_SPEED_KMH * 60
            else:
                d = haversine_km(*pos, best["loc"].latitude, best["loc"].longitude) * ROAD
                km += d
                t += d / CITY_SPEED_KMH * 60
            pos = (best["loc"].latitude, best["loc"].longitude)
            pred_free[lid] -= 1
            if true_free[lid] > 0:
                true_free[lid] -= 1
                per[lid] = per.get(lid, 0) + 1
                done = True
                break
            tried.add(lid)
            failed += 1
            t += CIRCLE_MIN
            km += CIRCLE_MIN / 60 * CITY_SPEED_KMH * 0.6
        search += t
        if done:
            parked += 1
        else:
            unparked += 1
    return _metrics(parked, failed, search, km, per, len(trips), unparked)


def _impact_text(wo: dict, wi: dict, drivers: int, shortage: int) -> str:
    dt = wo["avg_search_time_min"] - wi["avg_search_time_min"]
    dk = wo["extra_distance_km"] - wi["extra_distance_km"]
    head = (f"In this simulation of {drivers} drivers, AI guidance changes average search time from "
            f"{wo['avg_search_time_min']:.1f} to {wi['avg_search_time_min']:.1f} min")
    if dt > 0.05:
        head += f" ({dt:.1f} min saved per driver)"
        head += f" and avoids about {dk:.1f} km of searching." if dk > 0.05 else f", at the cost of about {-dk:.1f} km of extra driving."
    else:
        # Low demand: the nearest facility already has space, and guidance that also weighs price and
        # availability can send some drivers further away. Report it plainly instead of as a "saving".
        head += (f" ({-dt:.1f} min slower per driver, {max(0.0, -dk):.1f} km more driving). Parking is not scarce here, "
                 "so guidance that also weighs price and availability adds a small detour instead of saving time.")
    parts = [head]
    if wi["parked"] != wo["parked"]:
        parts.append(f"{wi['parked'] - wo['parked']:+d} more drivers find parking.")
    if shortage:
        parts.append(f"Even with guidance, demand exceeds the simulated free capacity within {SEARCH_RADIUS_KM:g} km by about {shortage} space{'s' if shortage != 1 else ''} – "
                     "operators should open overflow parking or encourage public transport.")
    return " ".join(parts)


def apply_to_live(db: Session, p: ScenarioIn, result: dict) -> list[dict]:
    """Optionally push the scenario's effect into the live demo database via the event engine."""
    from .engine import engine

    events: list[dict] = []
    t = p.scenario_type
    if t == "facility_closure" and result["target_location"]:
        events += engine.apply_event(db, "facility_unavailable", result["target_location"]["id"], source="simulation")
    elif t == "vehicles_leave" and result["target_location"]:
        events += engine.apply_event(db, "vehicle_exit", result["target_location"]["id"], count=p.vehicles_leaving or 8)
    else:
        for row in result["locations"]:
            n = row["parked_with_ai"]
            if n and row["open"]:
                events += engine.apply_event(db, "vehicle_entry", row["location_id"], count=n)
    return events
