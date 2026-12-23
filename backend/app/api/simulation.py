from __future__ import annotations

import json

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from ..database import SessionLocal, engine as db_engine, get_db
from ..models import SimulationScenario, User
from ..schemas import ScenarioIn, SimulationEventIn, SimulationStartIn
from ..security import require_admin
from ..simulation import scenarios
from ..simulation.engine import engine

router = APIRouter(prefix="/api/simulation", tags=["Simulation (software-only demo events)"])


@router.get("/status")
def status(db: Session = Depends(get_db)):
    return {**engine.state(), "recent_events": engine.recent_events(db)}


@router.post("/start")
def start(data: SimulationStartIn, _: User = Depends(require_admin)):
    return engine.start(data.speed, data.scenario, data.seed, data.target_location_id)


@router.post("/pause")
def pause(_: User = Depends(require_admin)):
    return engine.pause()


@router.post("/resume")
def resume(_: User = Depends(require_admin)):
    return engine.resume()


@router.post("/speed")
def speed(value: float = Query(..., ge=0.25, le=10), _: User = Depends(require_admin)):
    return engine.set_speed(value)


@router.post("/step")
def step(ticks: int = Query(1, ge=1, le=50), db: Session = Depends(get_db), _: User = Depends(require_admin)):
    """Run simulation ticks synchronously (useful for a controlled, repeatable demo)."""
    events = []
    for _i in range(ticks):
        events += engine.tick(db)
    return {"events": events, **engine.state()}


@router.post("/reset")
def reset(_: User = Depends(require_admin)):
    """Stop the engine and restore the deterministic demo dataset (users, facilities, history, bookings)."""
    from ..seed import reset_demo

    engine.stop()
    reset_demo(db_engine, SessionLocal)
    engine.seed = 42
    return {"status": "reset", "message": "Demo data restored to its initial seeded state. The trained ML model is kept."}


@router.post("/event")
def trigger_event(data: SimulationEventIn, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    events = engine.apply_event(db, data.event_type, data.location_id, data.count, data.percent)
    return {"events": events, "count": len(events)}


@router.get("/scenarios")
def list_scenarios(db: Session = Depends(get_db)):
    history = db.query(SimulationScenario).order_by(SimulationScenario.created_at.desc()).limit(10).all()
    return {
        "available": [{"type": k, **v} for k, v in scenarios.SCENARIOS.items()],
        "history": [{"id": h.id, "scenario_name": h.scenario_name, "scenario_type": h.scenario_type,
                     "parameters": json.loads(h.parameters), "created_at": h.created_at,
                     "summary": json.loads(h.result).get("expected_impact")} for h in history],
    }


@router.post("/scenario")
def run_scenario(data: ScenarioIn, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    result = scenarios.run_scenario(db, data)
    if data.apply_to_live:
        result["applied_events"] = len(scenarios.apply_to_live(db, data, result))
    return result
