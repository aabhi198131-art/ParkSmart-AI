# Requirements & Traceability

Status key: ✅ implemented and verified · ⚠️ implemented with a stated limitation · ❌ out of scope by design.

## Functional requirements

| ID | Requirement | Status | Where |
|---|---|---|---|
| F1 | Landing page with hero, CTAs (FIND PARKING / EXPLORE PARKSMART AI), features, how it works | ✅ | `pages/Home.tsx` |
| F2 | Registration and login with JWT, bcrypt, roles driver/admin; separate driver and admin login portals | ✅ | `api/auth.py`, `security.py`, `pages/Login.tsx`, `Register.tsx` |
| F3 | Driver dashboard | ✅ | `pages/DriverDashboard.tsx`, `GET /api/dashboard/driver` |
| F4 | Search with filters (destination, vehicle, price, distance, EV, time window, free-only) and sorting | ✅ | `pages/FindParking.tsx`, `GET /api/parking/locations` |
| F5 | Interactive map with availability markers, destination radius and heat mode | ✅ | `components/ParkingMap.tsx` (Leaflet + OSM) |
| F6 | Facility details with forecasts and arrival intelligence | ✅ | `pages/ParkingDetails.tsx` |
| F7 | Visual slot selection, available per time window | ✅ | `components/SlotGrid.tsx`, `pages/SlotSelection.tsx` |
| F8 | Booking engine with validation and double-booking prevention | ✅ | `services/booking_service.py`; concurrency test |
| F9 | Booking confirmation, active bookings, history, cancellation | ✅ | `BookingConfirmation.tsx`, `BookingHistory.tsx` |
| F10 | Vehicles and profile management, change password | ✅ | `Vehicles.tsx`, `Profile.tsx` |
| A1 | Availability prediction at 15/30/60 min with MAE/RMSE/R² and a baseline fallback | ⚠️ trained on synthetic data | `ai/train_model.py`, `ai/prediction.py` |
| A2 | Weighted recommendation (40/35/25) with explanations | ✅ | `ai/recommendation.py`, `AIRecommendations.tsx` |
| A3 | Demand intelligence (peaks, weekday/weekend, utilisation, trends) | ✅ | `ai/demand_analysis.py`, `Analytics.tsx` |
| I1 | Demand heatmap with alternatives | ✅ | `DemandHeatmap.tsx`, `GET /api/ai/heatmap` |
| I2 | Arrival intelligence (expected free spaces, probability full) | ✅ | `GET /api/ai/arrival` |
| I3 | What-if simulator, 6 scenarios, with vs without AI | ⚠️ simplified agent model | `simulation/scenarios.py`, `Simulation.tsx` |
| I4 | Savings estimator with transparent formulas | ✅ | `ai/savings.py`, `Savings.tsx` |
| I5 | EV support (EV bays, charger status, EV filter) | ✅ | models, filters, slot grid |
| M1 | Admin command center | ✅ | `AdminDashboard.tsx`, `GET /api/admin/overview` |
| M2 | CRUD for facilities, slots, bookings and users | ✅ | `ManageLocations/Slots/Bookings/Users.tsx` |
| M3 | Analytics, reports and CSV export | ✅ | `Analytics.tsx`, `Reports.tsx`, `GET /api/admin/reports/bookings.csv` |
| M4 | Settings (weights, thresholds, assumptions) and model retraining | ✅ | `AdminSettings.tsx`, `AIPredictions.tsx` |
| S1 | Simulation engine: start/pause/resume/reset/speed/seed/step and event history | ✅ | `simulation/engine.py` |
| S2 | Live demo mode (10 steps) | ✅ | `LiveDemo.tsx` |
| D1 | Seed data: ≥ 5 facilities, ~100 slots, history, users, bookings, events | ✅ | 7 facilities, 126 slots, ≈ 28k history rows |
| X1 | IoT / sensors / CCTV / RFID / barrier gates | ❌ excluded by the brief | n/a |
| X2 | Payments | ❌ not in scope | prices are estimates |

## Non-functional requirements

| Requirement | How it is met |
|---|---|
| Security | bcrypt hashes; JWT secret from env or an auto-generated git-ignored file; server-side role checks; Pydantic validation on every input; no secrets in source |
| Data honesty | "DEMO DATA" badge; data notes on every data page; `source` columns; SIMULATED/estimate labels; metrics served from training output |
| Reliability | SQLite WAL with busy timeout; three-layer booking protection; consistent JSON errors (`{detail, status}`); a health endpoint |
| Usability | responsive layout, dark mode, loading, empty and error states, toasts, keyboard-accessible controls |
| Accessibility | text labels alongside colours; colour-blind-validated chart palette; ARIA labels on slot buttons and dialogs |
| Performance | forecast ≈ 15 ms, recommendation ≈ 130 ms, demand analytics ≈ 0.5 s on demo data; lazy-loaded routes |
| Portability | free/open-source stack only; PostgreSQL-ready configuration |
| Testability | 55 backend + 9 frontend automated tests |
