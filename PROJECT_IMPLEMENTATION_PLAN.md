# Project Implementation Plan — ParkSmart AI

This is the plan the build followed. Every phase below has been implemented and verified; see
[docs/TESTING_REPORT.md](docs/TESTING_REPORT.md).

| Phase | Scope | Output | Status |
|---|---|---|---|
| 1. Foundations | Repo layout, config via env, SQLAlchemy models with constraints, JWT/bcrypt security, error handling | `backend/app/{config,database,models,security,main}.py` | ✅ |
| 2. Demo data | Fictional facilities, slots, users; synthetic 42-day history generator; bookings and events; idempotent seed and reset | `demo_data.py`, `ai/dataset_generator.py`, `seed.py` | ✅ |
| 3. Core APIs | Auth, users/vehicles, facilities and slots CRUD, search/filter/sort, map endpoints | `api/auth.py`, `api/parking.py`, `api/slots.py` | ✅ |
| 4. Booking engine | Validation rules, overlap check, locking, conditional reservation, maintenance job | `services/booking_service.py`, `api/bookings.py` | ✅ |
| 5. AI module A | Shared features, time-aware training, baselines, metrics, model persistence, fallback, uncertainty | `ai/features.py`, `ai/train_model.py`, `ai/prediction.py` | ✅ |
| 6. AI modules B and C | Weighted, explained recommendations; arrival risk; demand analytics; heatmap; savings | `ai/recommendation.py`, `ai/demand_analysis.py`, `ai/savings.py` | ✅ |
| 7. Simulation | Threaded event engine; what-if scenarios with vs without AI; apply-to-live | `simulation/engine.py`, `simulation/scenarios.py` | ✅ |
| 8. Admin analytics | Overview, occupancy, revenue, reports, CSV, settings | `api/analytics.py`, `services/settings_service.py` | ✅ |
| 9. Frontend shell | Vite + Tailwind theme (light/dark), API client, auth context, layouts, UI kit, charts, map | `frontend/src/{components,layouts,context,services}` | ✅ |
| 10. Driver portal | Dashboard, find parking, details, slot selection, confirmation, bookings, AI pages, heatmap, savings, vehicles, profile | `frontend/src/pages/*` | ✅ |
| 11. Admin console | Command center, CRUD pages, analytics, simulation, reports, settings, live demo | `frontend/src/pages/*` | ✅ |
| 12. Quality | pytest (55), Vitest (9), type check, build, lint, E2E smoke, browser crawl, fixes | `backend/tests`, `frontend/src/test` | ✅ |
| 13. Documentation | README and docs/* | this repo | ✅ |

## Key technical decisions

- **SQLite with a PostgreSQL-ready design.** There is zero setup for the hackathon. Row locks (`with_for_update`) are already coded for PostgreSQL.
- **Predict occupancy ratio, not counts.** One model generalises across facility sizes, and the output is bounded to capacity.
- **Seasonal profile as a feature, and as a baseline.** This gives an honest comparison and a sensible fallback for new facilities.
- **Synthetic data generator in the repo.** It is reproducible (seed 42) and every record is labelled `synthetic`.
- **Free map stack.** Leaflet with OpenStreetMap tiles; straight-line distance with a road factor instead of a paid routing API.
- **Virtual environment outside OneDrive.** OneDrive file locks broke pip installs inside the synced folder.
- **scikit-learn 1.7.2.** The newest wheels were blocked by Windows Smart App Control on the development machine.
