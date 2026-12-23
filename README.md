# ParkSmart AI — *Find Smart. Park Easy.*

An AI-powered smart parking web platform built for a Smart City hackathon. Drivers search for parking near a destination,
see **current availability plus ML forecasts for +15/+30/+60 minutes**, get **explained recommendations**, and **book an exact slot**
with server-side double-booking prevention. Operators get a command center, CRUD for facilities/slots/bookings/users, demand
analytics, reports with CSV export, a software-only **event simulation engine** and a **what-if simulator** comparing outcomes
with and without AI guidance.

> **Prototype transparency.** This is a software-only prototype. There is no IoT, sensor, camera, RFID or barrier hardware.
> The 7 facilities are fictional records at illustrative coordinates in **Hassan, Karnataka**, the 6 weeks of history are **synthetic**,
> and live changes come from bookings and a clearly-labelled simulation engine. Nothing in the app is verified real-time
> parking availability. Prices are demo values; no payments are processed. It is **not production-ready** (see
> [docs/FUTURE_ENHANCEMENTS.md](docs/FUTURE_ENHANCEMENTS.md) and *Limitations* below).

## Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite 8, TypeScript, Tailwind CSS 4, React Router 7, TanStack Query 5, Axios, Recharts 3, Leaflet / react-leaflet 5 (OpenStreetMap tiles), Framer Motion, Lucide icons, Sonner |
| Backend | FastAPI, Pydantic v2, SQLAlchemy 2, SQLite (WAL) — DB URL is configurable for PostgreSQL |
| Auth | JWT (HS256, python-jose), bcrypt password hashing, role-based access (driver / admin) |
| AI | scikit-learn `RandomForestRegressor` (multi-output), pandas, numpy, joblib |
| Tests | pytest + FastAPI TestClient (backend), Vitest + Testing Library + jsdom (frontend) |

All tools are free and open source. No paid APIs are needed. One **optional** key, for Geoapify's free tier, adds real address search (see below); without it everything still works using the built-in demo landmarks.

## Quick start (Windows)

Prerequisites: Python 3.11+ (developed on 3.14), Node.js 20+.

```powershell
.\setup.ps1            # venv at %USERPROFILE%\.venvs\parksmart-ai + pip install + npm install
.\start-backend.ps1    # http://127.0.0.1:8000   (Swagger UI: /docs)
.\start-frontend.ps1   # http://localhost:5173
```

On first start in demo mode the backend creates `backend/data/parksmart.db`, seeds demo data (~2 s) and trains the model in
the background (~10–30 s). Until the model is ready, forecasts use a clearly-labelled seasonal baseline.

Manual equivalent (any OS):

```bash
python -m venv ~/.venvs/parksmart-ai
~/.venvs/parksmart-ai/bin/pip install -r backend/requirements.txt      # Scripts\ on Windows
cd backend && ~/.venvs/parksmart-ai/bin/python -m uvicorn app.main:app --port 8000
cd frontend && npm install && npm run dev
```

## Demo credentials

| Role | Email | Password |
|---|---|---|
| Admin | `admin@parksmart.ai` | `Admin@123` |
| Driver | `driver@parksmart.ai` | `Driver@123` |
| Driver | `rahul@parksmart.ai` | `Driver@123` |
| Driver | `priya@parksmart.ai` | `Driver@123` |

Drivers and admins have **separate login portals**: `/login` lets you choose, `/login/driver` is the driver portal (lists the three driver accounts) and `/login/admin` is the admin portal. Each demo account has **Fill** and one-click **Log in** buttons. A portal refuses accounts of the other role without creating a session.

The two portals are fully separate. Each has its **own session**, so a driver login opens only the driver portal (`/app/*`) and an admin login opens only the admin portal (`/admin/*`). Each sidebar lists only its own portal's pages, and opening the other portal's pages sends you to that portal's login. You can be logged in to both at once in different tabs of the same browser, and logging out of one leaves the other alone. Admins view facility details inside the admin portal (`/admin/parking/:id`) without booking buttons. The Live Demo Guide opens driver steps in a new tab. These accounts only exist in demo mode.

**Demo city.** The demo is set in Hassan. The city is defined in `backend/app/demo_data.py` (`DEMO_CITY`, facilities, landmarks, event venue) and `frontend/src/config/city.ts` (map centre, default destination). To change it, edit both, then run `python -m scripts.reset_demo --retrain`.

**Current location.** When a driver opens the dashboard or Find Parking, the browser asks for location permission (free, on-device geolocation; no external API). Inside the demo coverage area (within 15 km of a demo facility in Hassan) results are sorted around the driver's position, and the map marks "You are here". Further away, or if permission is denied, the page says so and searches around Mahaveera Circle. Picking a destination by hand is never overwritten.

### Optional: Geoapify address search

With a [Geoapify](https://www.geoapify.com) API key (free tier, no card), drivers can type any street address or place into the destination box, and the location banner shows the street address of their current position (for example "Hassan Junction, Pragathi Nagar, Hassan").

1. Create a free account at https://myprojects.geoapify.com, create a project, and copy its API key.
2. Run `.\set-geoapify-key.ps1` and paste the key; it is hidden as you type. This writes `PARKSMART_GEOAPIFY_API_KEY=...` to `backend/.env`, which is git-ignored. You can also add that line yourself.
3. Restart the backend (`.\start-backend.ps1`).

The backend calls Geoapify on the browser's behalf (`/api/geo/*`, drivers must be logged in), so the key never reaches the browser, the logs or an error message. Results are cached in memory to save free-tier quota. Parking facilities are the Hassan demo set, so searching an address outside Hassan returns facilities a long way off.

## Common tasks

| Task | How |
|---|---|
| Reset demo data | Admin → Simulation → **Reset demo data**, or `POST /api/simulation/reset`, or `cd backend; python -m scripts.reset_demo` (add `--retrain` to retrain too) |
| Retrain the model | Admin → AI Predictions → **Retrain model**, or `POST /api/ai/train`, or `cd backend; python -m scripts.train_model` |
| Regenerate the synthetic dataset as CSV | `cd backend; python -m scripts.generate_dataset` |
| Run backend tests | `cd backend; python -m pytest -q` |
| Run frontend tests | `cd frontend; npm test` |
| Production build of the frontend | `cd frontend; npm run build` |
| Guided hackathon demo | Admin → **Live Demo Guide** (`/admin/demo`), see [docs/HACKATHON_DEMO_GUIDE.md](docs/HACKATHON_DEMO_GUIDE.md) |

Use the venv's Python (`%USERPROFILE%\.venvs\parksmart-ai\Scripts\python`) for all backend commands.

## Project structure

```
parksmart AI/
├── backend/
│   ├── app/
│   │   ├── main.py              # app factory, lifespan (init DB, seed, load/train model, background jobs), error handlers
│   │   ├── config.py database.py models.py schemas.py security.py seed.py demo_data.py
│   │   ├── api/                 # auth, parking, slots, bookings, ai, analytics, simulation routers
│   │   ├── services/            # booking, parking, availability, settings, snapshot services
│   │   ├── ai/                  # dataset_generator, features, train_model, prediction, recommendation, demand_analysis, savings
│   │   │   └── models/          # parking_rf.joblib + model_metadata.json (generated)
│   │   └── simulation/          # engine.py (live event engine), scenarios.py (what-if simulator)
│   ├── scripts/                 # train_model, reset_demo, generate_dataset
│   ├── tests/                   # 55 pytest tests
│   ├── requirements.txt
│   └── .env.example
├── frontend/
│   └── src/
│       ├── pages/               # 26 pages (landing, auth, driver portal, admin console, live demo)
│       ├── components/          # ui kit, ParkingMap, charts, SlotGrid, ParkingCard, DestinationPicker
│       ├── layouts/ context/ hooks/ services/api.ts types/ utils/
│       └── test/                # Vitest tests
├── docs/                        # project documentation
├── PROJECT_IMPLEMENTATION_PLAN.md
├── setup.ps1  start-backend.ps1  start-frontend.ps1
└── README.md
```

## Documentation

- [Project overview](docs/PROJECT_OVERVIEW.md)
- [Requirements & traceability](docs/REQUIREMENTS.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Database design](docs/DATABASE_DESIGN.md)
- [AI methodology & honest evaluation](docs/AI_METHODOLOGY.md)
- [API documentation](docs/API_DOCUMENTATION.md) (live Swagger UI at `http://127.0.0.1:8000/docs`)
- [Testing report](docs/TESTING_REPORT.md)
- [Hackathon demo guide](docs/HACKATHON_DEMO_GUIDE.md)
- [Future enhancements](docs/FUTURE_ENHANCEMENTS.md)
- [Implementation plan](PROJECT_IMPLEMENTATION_PLAN.md)

## Limitations (summary)

- **Data:** synthetic history and fictional facilities. Model accuracy figures describe fit to synthetic data and say nothing about real-world accuracy.
- **Model:** the RandomForest roughly **matches a seasonal-average baseline** and clearly beats a persistence baseline. On this synthetic data it adds little beyond the seasonal pattern (details in [AI_METHODOLOGY](docs/AI_METHODOLOGY.md)).
- **What-if results** come from a simplified agent model and are not measured improvements.
- **Travel times** are straight-line estimates. There is no routing engine or traffic data.
- **Infrastructure:** single-process SQLite with an in-process lock for booking safety. Multi-instance deployments need PostgreSQL (row locks are already used) and an external job scheduler.
- **Not built:** payments, email/SMS, refresh-token rotation, rate limiting and an audit log.
- **Windows note:** scikit-learn is pinned to **1.7.2** because Windows Smart App Control blocked the 1.10 binary wheels on the development machine.
