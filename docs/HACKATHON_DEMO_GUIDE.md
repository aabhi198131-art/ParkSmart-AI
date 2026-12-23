# Hackathon Demo Guide (≈ 7 minutes)

## Before you present

1. Start both servers: `.\start-backend.ps1` and `.\start-frontend.ps1`. Open http://localhost:5173.
2. Open the **Admin portal** (`/login/admin`) and log in as `admin@parksmart.ai` / `Admin@123`. Go to **Simulation → Reset demo data** for a deterministic state.
3. Open **Live Demo Guide** (`/admin/demo`). It is a 10-step checklist whose buttons call the real backend.
4. In another tab of the same browser (the portals have separate sessions), log in through the **Driver portal** (`/login/driver`, `driver@parksmart.ai` / `Driver@123`). Allow location if asked. Outside Hassan the app will say you are outside the demo area and search around Mahaveera Circle, which is the intended fallback.
5. Internet access is needed for map tiles only. Everything else runs locally.

## Script

| # | Show | Say |
|---|---|---|
| 1 | Landing page | "Drivers circle because availability is invisible. ParkSmart AI: Find Smart. Park Easy." Point out the live stats and the honesty note. |
| 2 | Admin → Overview | City-wide occupancy, demand distribution and recent events, all from the database (demo data, labelled). |
| 3 | Driver → Find Parking, destination **Mahaveera Circle** (or Sri Hasanamba Temple) | Filters, sorting, and list or map view. Each card shows free now, estimated free in 60 minutes, and the demand level as text. |
| 4 | Driver → AI Recommendations | Ranked results with a score breakdown (40/35/25) and a plain-English reason. Switch the preference to *Cheapest* and watch the ranking change. |
| 5 | Driver → AI Predictions / facility details | The +15/+30/+60 forecast with an uncertainty band. Model metrics against **two baselines**: "it matches a seasonal baseline on synthetic data. We show that rather than inflate it." |
| 6 | Book a slot | Visual slot grid → confirm → booking reference. Then try the same slot and window from the second account: **409, no double booking**. |
| 7 | Driver → Demand Heatmap | Colour plus label per facility, with arrival intelligence: "probability it is full when you arrive". |
| 8 | Admin → Simulation → Live engine | Start the engine (speed ×2) or trigger "Vehicle enters ×6". Event history updates, and the map and dashboard react. |
| 9 | Admin → Simulation → What-if | Run **Shopping mall demand surge** in the sandbox. Compare search time and failed attempts with and without AI, including the detour cost and the stated assumptions. |
| 10 | Admin → Analytics / Reports / Savings | Peak hours, utilisation classes, CSV export, savings estimator. Close with limitations and next steps (real sensor feeds, PostgreSQL, routing). |

## Likely judge questions

- **"Is this real-time data?"** No. The facilities and history are synthetic, and live changes come from bookings and a labelled simulator. The architecture has a clear seam (`parking_events` and `parking_history` with a `source` column) where real sensor or operator feeds would plug in.
- **"How accurate is the AI?"** On held-out synthetic data the +60 min MAE is about 0.85 spaces, compared with 0.88 for the seasonal baseline and 1.48 for persistence. That measures fit to the generator; real-world accuracy has to be validated with real data.
- **"How do you prevent double booking?"** A process lock, a row lock on PostgreSQL, an overlap check, and a conditional `available → reserved` update that must affect exactly one row. A 10-thread concurrency test covers it.
- **"Why a random forest?"** It handles non-linear time and state interactions, needs no feature scaling, is robust on tabular data, gives feature importances for explainability, and trains in seconds.

## Recovery

- Something looks off: Simulation → **Reset demo data**.
- Forecasts say "baseline": the model is still training after a fresh start. Wait about 30 s, or press AI Predictions → Retrain.
- No map tiles: no internet. The list view and all other features still work.
