"""ParkSmart AI – FastAPI application entry point."""
from __future__ import annotations

import logging
import threading
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from starlette.exceptions import HTTPException as StarletteHTTPException

from .ai.prediction import predictor
from .api import ai, analytics, auth, bookings, geo, parking, simulation, slots
from .config import get_settings
from .database import SessionLocal, engine, init_db
from .seed import seed_demo
from .services.booking_service import run_maintenance
from .services.snapshot_service import record_snapshots
from .simulation.engine import engine as sim_engine

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("parksmart")
settings = get_settings()
_stop_jobs = threading.Event()


def _background_jobs() -> None:
    """Every minute: complete/expire bookings. Every 5 minutes: record live occupancy snapshots."""
    last_snapshot = 0.0
    while not _stop_jobs.wait(60):
        db = SessionLocal()
        try:
            run_maintenance(db)
            if time.time() - last_snapshot >= 300:
                record_snapshots(db, min_interval_s=240)
                last_snapshot = time.time()
        except Exception:
            db.rollback()
            log.exception("Background job failed")
        finally:
            db.close()


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    db = SessionLocal()
    try:
        if settings.is_demo and settings.seed_demo_data and seed_demo(db):
            log.info("Demo data seeded")
        run_maintenance(db)
    finally:
        db.close()
    if not predictor.load() and settings.auto_train_model:
        log.info("No trained model found – training in the background (baseline forecasts are used meanwhile)")
        ai.start_training(background=True)
    if settings.enable_background_jobs:
        _stop_jobs.clear()
        threading.Thread(target=_background_jobs, name="parksmart-jobs", daemon=True).start()
    yield
    _stop_jobs.set()
    sim_engine.stop()


app = FastAPI(
    title="ParkSmart AI API",
    description="AI-Powered Smart Parking Management System – *Find Smart. Park Easy.*\n\n"
    "All parking facilities are fictional demonstration records; availability is database/simulation driven.",
    version="1.0.0",
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition"],
)


@app.middleware("http")
async def request_logging(request: Request, call_next):
    start = time.perf_counter()
    response = await call_next(request)
    ms = (time.perf_counter() - start) * 1000
    if request.url.path.startswith("/api"):
        log.info("%s %s -> %s (%.0f ms)", request.method, request.url.path, response.status_code, ms)
    return response


@app.exception_handler(StarletteHTTPException)
async def http_error(_: Request, exc: StarletteHTTPException):
    return JSONResponse(status_code=exc.status_code, content={"detail": exc.detail, "status": exc.status_code},
                        headers=getattr(exc, "headers", None))


@app.exception_handler(RequestValidationError)
async def validation_error(_: Request, exc: RequestValidationError):
    errors = []
    for e in exc.errors():
        field = ".".join(str(p) for p in e.get("loc", []) if p not in ("body", "query", "path"))
        msg = str(e.get("msg", "Invalid value")).removeprefix("Value error, ")
        errors.append({"field": field, "message": msg})
    summary = "; ".join(f"{e['field']}: {e['message']}" if e["field"] else e["message"] for e in errors)
    return JSONResponse(status_code=422, content={"detail": summary or "Invalid request", "errors": errors, "status": 422})


@app.exception_handler(Exception)
async def unhandled_error(_: Request, exc: Exception):
    log.exception("Unhandled error: %s", exc)
    return JSONResponse(status_code=500, content={"detail": "Internal server error", "status": 500})


for r in (auth.router, auth.users_router, parking.router, parking.map_router, slots.router, bookings.router, ai.router,
          analytics.router, analytics.dashboard_router, simulation.router, geo.router):
    app.include_router(r)


@app.get("/api/health", tags=["Health"])
def health():
    db_ok = True
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
    except Exception:
        db_ok = False
    return {
        "status": "ok" if db_ok else "degraded",
        "database": "ok" if db_ok else "unavailable",
        "environment": settings.environment,
        "model": {"ready": predictor.ready, "version": predictor.version},
        "simulation": sim_engine.status,
    }


@app.get("/", include_in_schema=False)
def root():
    return {"name": "ParkSmart AI API", "docs": "/docs", "health": "/api/health"}
