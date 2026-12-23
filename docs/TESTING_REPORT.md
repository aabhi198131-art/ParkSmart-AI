# Testing Report

All results below were produced by actually running the commands on the development machine (Windows 11, Python 3.14,
Node 22) on 2026-12-22. Re-run them to check.

## Summary

| Suite | Command | Result |
|---|---|---|
| Backend unit + integration (pytest) | `cd backend; python -m pytest -q` | **64 passed**, 1 third-party deprecation warning, ≈ 40–50 s |
| Frontend unit/component (Vitest) | `cd frontend; npm test` | **17 passed** (4 files) |
| Frontend type check + production build | `cd frontend; npm run build` | `tsc -b` clean, Vite build succeeded |
| Frontend lint (oxlint) | `npx oxlint src` | 0 errors; warnings only (React fast-refresh and set-state-in-effect style hints) |
| End-to-end API smoke test (through the Vite proxy) | ad-hoc script | all checks passed (see below) |
| Browser crawl (headless Chrome via playwright-core, run outside the repo) | ad-hoc script | 30 page loads across visitor/driver/admin and light/dark: **0 console errors, 0 page errors, 0 HTTP 5xx, 0 error states** |

## Backend tests (`backend/tests`)

Each test run uses a fresh temporary SQLite database and model directory. A small model is trained once per session.

| File | Tests | What is verified |
|---|---|---|
| `test_auth.py` | 7 | register/login/me; duplicate email; password-strength validation; invalid credentials; bcrypt hashes stored (never plain text); role permissions (driver blocked from admin endpoints → 403); vehicle CRUD |
| `test_parking.py` | 9 | location listing with availability; search and filters; sorting by distance; location CRUD; capacity cannot drop below occupied; input validation; slot management; map endpoints; health |
| `test_bookings.py` | 10 | price calculation (car and bike rates); **double and overlapping bookings rejected**; duration/date rules; operating hours; cancellation rules (ownership, re-cancel 409, window freed); same-day reservation and release; occupied slot cannot be booked today; maintenance completes finished bookings; **10 concurrent threads booking one slot → exactly one succeeds** |
| `test_ai.py` | 16 | synthetic dataset reproducible and bounded; **feature parity between training and inference**; training produces evaluated metrics and baselines; insufficient data raises; baseline fallback when the model is missing; predictions bounded to [0, capacity] including extreme states; prediction history throttled; new facility without history uses the category curve; metrics endpoint; recommendation ranking and explanations; exclusions (incompatible, closed); preference changes ranking; arrival intelligence; demand analytics and heatmap; savings formulas |
| `test_geo.py` | 9 | Geoapify proxy with the external API mocked (no network, no real key): status without a key; 503 without a key; login required; autocomplete maps results, biases towards the driver and is cached; reverse geocoding; invalid key, rate-limit and server errors mapped to 502/429/502; network failure; **the key never appears in any response** |
| `test_simulation.py` | 13 | entry/exit, reservation/cancellation, demand and outage events; engine ticks deterministic for a seed; start/pause/resume/speed controls; reset restores seed state; all 6 what-if scenarios (guidance never parks fewer drivers; when it is slower the impact text says so; under heavy crowding it saves time); applying a scenario to live data; **end-to-end booking reflected in the admin dashboard**; demand surge and closure change recommendations; reports and CSV export; settings validation; mall-surge overflow redirected with detour cost |

## Frontend tests (`frontend/src/test`)

| File | What is verified |
|---|---|
| `utils.test.ts` | duration calculation, time formatting, every demand level has a text label |
| `components.test.tsx` | ErrorState shows its message and calls Retry; DemandBadge renders a text label; SlotGrid disables occupied and already-booked slots and selects bookable ones |
| `routes.test.tsx` | `/login` links to separate driver and admin portals; anonymous users are sent from `/admin` to the admin portal (admin demo account only) and from `/app/*` to the driver portal (driver demo accounts only); unknown routes show the 404 page; **separate sessions**: a driver session cannot open the admin portal and an admin session cannot open the driver portal (the other session is left untouched), and a logged-in driver opening the driver login lands in the driver portal, which has no admin links |
| `location.test.ts` | haversine distance; a device position inside the demo area becomes the search point; a position far from every facility falls back to the default destination (Mahaveera Circle) and is reported as outside; a denied permission keeps the current destination |

## Browser check of portals and current location (live servers, headless Chrome)

Run on 2026-12-22 with faked browser positions, 9/9 checks passed and there were no console errors: a driver account is refused at the admin portal and no session is stored; the admin demo login reaches `/admin` and logging out returns to the admin portal; an admin account is refused at the driver portal; a driver positioned near Indiranagar has their location detected automatically and Find Parking lists Metro Parking (the closest) first. Re-run on 2026-12-23 after the switch to Hassan: a driver positioned at Hassan Junction is detected automatically and Railway Station Parking (the closest) is listed first; 9/9 passed; a position in Delhi shows the outside-coverage fallback; a denied permission shows the blocked-location fallback. Real GPS accuracy depends on the device and was not tested.

## Browser check of separate portals (live servers, headless Chrome)

Run on 2026-12-22, 13/13 checks passed and there were no console errors:
- A driver login opens `/app` and its sidebar has no admin links. With only a driver session, `/admin` and `/admin/analytics` go to the admin login.
- An admin login in the same browser opens the admin page that was asked for, and its sidebar has no driver links. A driver tab keeps showing the driver portal.
- Admin recommendations have no "Book Now" button. Details open at `/admin/parking/:id` with no "Select a slot" button.
- Logging out of the admin portal leaves the driver session intact. With only an admin session, `/app` and `/app/find` go to the driver login.

## End-to-end smoke test (live servers)

Run against `http://localhost:5173` with the API proxied to the backend:
- Health OK; model ready.
- A driver token gets **403** on `/api/admin/overview`.
- The recommendation for the default destination returned a ranked, explained list.
- A booking for tomorrow returned 201. A second user booking an overlapping window on the same slot got **409** ("already has a booking that overlaps this time window"). Cancellation returned 200.
- A simulation event (3 vehicle entries) was recorded with `source=simulation`.
- All admin analytics endpoints, the heatmap, demand analytics, reports, simulation status and arrival intelligence returned 200.

## Issues found and fixed during testing

1. **What-if: isolated facility.** The Mall facility (≈ 3.4 km from its nearest neighbour) could not redirect overflow drivers because the simulator used a 3 km radius. The radius now matches the app's 5 km max search distance.
2. **What-if: unfair comparison.** The with-AI run did not charge the extra distance to a farther recommended facility. The detour is now charged, so reported savings are lower but fair.
3. **What-if: shortage miscount.** The shortage was computed against all city capacity, including unreachable facilities. It now uses capacity within reach, and the UI shows that number.
4. **Time-dependent tests.** Two tests assumed a particular time of day because demo occupancy follows the clock. They now hold at any hour.
5. **Charts.** Bar-chart category labels overlapped; they now wrap onto two lines. A tooltip formatter used unsafe optional chaining; it is now null-safe.

## Not tested / known gaps

- No automated browser E2E suite is committed. The browser crawl was a one-off check.
- No load or performance testing beyond the concurrency test.
- Accessibility was reviewed by hand (labels, roles, contrast-checked palette), not audited with automated tools.
- Mobile layouts were built responsively but were checked only at desktop width in the crawl.
- Tile loading from OpenStreetMap needs internet access. The map shows a fallback banner when tiles fail.
