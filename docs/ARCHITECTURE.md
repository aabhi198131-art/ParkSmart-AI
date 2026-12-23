# Architecture

```
┌────────────────────────── Browser ──────────────────────────┐
│ React 19 SPA (Vite)                                         │
│  pages/ ── TanStack Query ── services/api.ts (Axios + JWT)  │
│  Leaflet map (OSM tiles) · Recharts · Tailwind · Framer     │
└───────────────┬─────────────────────────────────────────────┘
                │  /api/*  (Vite dev proxy → :8000; same-origin in prod)
┌───────────────▼─────────────────────────────────────────────┐
│ FastAPI app (app/main.py)                                    │
│  api/  auth · parking · slots · bookings · ai · analytics ·  │
│        simulation                                            │
│  security.py  JWT (HS256) + bcrypt + role dependencies       │
│  services/    booking · parking · availability · settings ·  │
│               snapshot                                       │
│  ai/          features · train_model · prediction ·          │
│               recommendation · demand_analysis · savings ·   │
│               dataset_generator                              │
│  simulation/  engine (thread) · scenarios (what-if)          │
│  background job thread: maintenance 60 s, snapshots 5 min    │
└───────────────┬───────────────────────────┬─────────────────┘
                │ SQLAlchemy 2              │ joblib
        ┌───────▼────────┐          ┌───────▼──────────────────┐
        │ SQLite (WAL)   │          │ app/ai/models/            │
        │ data/*.db      │          │ parking_rf.joblib +       │
        │ (PostgreSQL-   │          │ model_metadata.json       │
        │  ready URL)    │          └───────────────────────────┘
        └────────────────┘
```

## Request flow examples

**Recommendation** (`GET /api/ai/recommend`)
1. Load active facilities and their current availability by vehicle type, in one aggregate query.
2. For each facility, estimate travel time to the destination and run the forecast (`prediction.forecast_location`): features are built from the latest occupancy plus the historical profile.
3. Read predicted free spaces at arrival time, interpolated between the 15, 30 and 60-minute horizons and scaled by the vehicle-type share.
4. Exclude facilities that are closed, incompatible, over the user's limits, or predicted to be full. Each exclusion carries a reason.
5. Score, rank and explain each facility, then return the results with weights, contributions and the methodology text.

**Booking** (`POST /api/bookings`)
1. Validate the window: duration 30 min–12 h, at most 30 days ahead, inside opening hours, not in the past.
2. Inside a process-wide `RLock`:
   - lock the slot row (`SELECT … FOR UPDATE` on PostgreSQL)
   - check for overlapping active bookings on the same slot and date
   - enforce the limit of 5 active bookings per user
3. For same-day bookings, run a conditional `UPDATE parking_slots SET status='reserved' WHERE id=? AND status='available'`. It must affect exactly one row, otherwise the request returns 409.
4. Insert the booking, write a `parking_events` row, and commit.

A test fires 10 concurrent requests at one slot and asserts that exactly one succeeds.

## Background processing

A single daemon thread started in the FastAPI lifespan runs two jobs:
- **Every 60 s:** booking maintenance. It expires pending bookings, completes past ones, and releases reservations after the 15-minute grace period.
- **Every 5 min:** records a `parking_history` snapshot per facility with `source='live'`, so retraining can learn from live data.

The simulation engine runs in its own thread and is controlled from the API.

## Configuration

Settings come from environment variables prefixed `PARKSMART_` (see `backend/.env.example`). Runtime-tunable parameters
(weights, thresholds, estimator assumptions) live in the `system_configuration` table and are edited from Admin → Settings.

## Frontend structure

- `layouts/AppLayout.tsx`: sidebar navigation for each role, a mobile drawer, theme toggle and the "DEMO DATA" badge.
- `App.tsx`: lazy-loaded routes, a `RequireAuth` guard and an admin guard. The server also enforces roles.
- Data fetching uses TanStack Query. Live pages poll every 2–15 s, and mutations invalidate the affected queries.
- Every page has a loading state (skeletons), an empty state and an error state with Retry.
- Charts follow a validated colour-blind-safe palette. Demand levels always carry a text label, never colour alone.

## Deployment notes (not done in this prototype)

- Build the frontend with `npm run build` and serve `frontend/dist` behind a reverse proxy that routes `/api` to uvicorn.
- Use PostgreSQL via `PARKSMART_DATABASE_URL`, run multiple workers, and move the background jobs to a scheduler. With more than one process, the in-process lock is no longer enough; the row lock and the conditional update still protect bookings.
