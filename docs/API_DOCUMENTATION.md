# API Documentation

- Base URL: `http://127.0.0.1:8000`. Interactive Swagger UI is at **`/docs`** and the OpenAPI schema at `/openapi.json`.
- Auth: `Authorization: Bearer <JWT>` from `POST /api/auth/login`.
- Access levels: 🔓 public · 👤 logged-in user · 🛡 admin.
- Errors always look like `{"detail": "...", "status": <code>}`. Validation errors (422) also include `errors: [...]`.

## Auth & users

| Method | Path | Access | Description |
|---|---|---|---|
| POST | `/api/auth/register` | 🔓 | Create a driver account → token + user. Password needs ≥ 8 chars with a letter and a digit |
| POST | `/api/auth/login` | 🔓 | `{email, password}` → `{access_token, user}` |
| GET / PUT | `/api/auth/me` | 👤 | Current profile / update name and phone |
| POST | `/api/auth/change-password` | 👤 | `{current_password, new_password}` |
| GET / POST | `/api/users/me/vehicles` | 👤 | List / add vehicle `{vehicle_type, vehicle_number, nickname?}` |
| DELETE | `/api/users/me/vehicles/{id}` | 👤 | Remove vehicle |
| GET | `/api/users` | 🛡 | List users (`q`, `role`, paging) |
| PATCH | `/api/users/{id}` | 🛡 | `{is_active?, role?}` (admins cannot demote or deactivate themselves) |

## Parking & slots

| Method | Path | Access | Description |
|---|---|---|---|
| GET | `/api/parking/locations` | 🔓 | Search. Params: `q, lat, lng, vehicle_type, ev, max_price, max_distance, status, open_now, available_only, sort (distance\|price\|availability\|score\|name), with_predictions, page, page_size` |
| GET | `/api/parking/locations/{id}` | 🔓 | Details, availability and forecast summary |
| POST / PUT / DELETE | `/api/parking/locations[/{id}]` | 🛡 | Create / update / delete (`?force=true` to delete with bookings) |
| GET | `/api/parking/locations/{id}/slots` | 🔓 | Slots with `bookable` and `unavailable_reason` for an optional time window |
| POST | `/api/parking/locations/{id}/slots` | 🛡 | Bulk add `{vehicle_type, count}` |
| PUT / DELETE | `/api/parking/slots/{id}` | 🛡 | Change status (available/occupied/disabled) or type / delete |
| GET | `/api/parking/slots/{id}/history` | 🛡 | Event history for one slot |
| GET | `/api/map/locations` | 🔓 | Map markers with availability and demand level |
| GET | `/api/map/destinations` | 🔓 | Demo destination landmarks |

## Bookings

| Method | Path | Access | Description |
|---|---|---|---|
| POST | `/api/bookings` | 👤 | `{slot_id, booking_date, start_time, end_time, vehicle_id?}` → 201. Returns **409** on overlap or a slot that was just taken |
| GET | `/api/bookings/my` | 👤 | Own bookings (`status`, `q`, paging) |
| GET | `/api/bookings/{id}` | 👤 | Own booking (admins: any) |
| PATCH | `/api/bookings/{id}/cancel` | 👤 | Cancel an active booking |
| GET | `/api/bookings` | 🛡 | All bookings with filters |
| PATCH | `/api/bookings/{id}/confirm` | 🛡 | Confirm a pending booking |

## AI

| Method | Path | Access | Description |
|---|---|---|---|
| GET | `/api/ai/predict/{location_id}` | 🔓 | Forecast: horizons (+15/+30/+60) with predicted available/occupied, ±σ, trend, explanation, method, model version |
| GET | `/api/ai/predictions` | 🔓 | Forecasts for all facilities |
| GET | `/api/ai/prediction-history` | 🔓 | Logged predictions (`location_id`, `limit`) |
| GET | `/api/ai/recommend` | 🔓 | `lat, lng, vehicle_type, arrival_in_min?, origin_lat?, origin_lng?, duration_hours, max_price?, max_distance?, preference?, limit` |
| GET | `/api/ai/arrival` | 🔓 | `location_id, travel_minutes? or origin_lat/lng, vehicle_type` → expected free spaces at arrival, probability full, risk level |
| GET | `/api/ai/demand-analytics` | 🔓 | `days` (1–90) → hourly profile, peaks, weekday vs weekend, per-facility utilisation, trend, current and +60 min |
| GET | `/api/ai/heatmap` | 🔓 | Demand level per facility with lower-demand alternatives |
| GET | `/api/ai/model-metrics` | 🔓 | Metadata and evaluation of the current model |
| POST | `/api/ai/train` | 🛡 | Retrain in the background |
| GET | `/api/ai/savings/defaults` | 🔓 | Default estimator assumptions |
| POST | `/api/ai/savings` | 🔓 | Savings estimate from the given assumptions |
| GET | `/api/ai/savings/me` | 👤 | Estimate based on the user's own bookings |

## Dashboards, analytics & settings

| Method | Path | Access | Description |
|---|---|---|---|
| GET | `/api/dashboard/summary` | 🔓 | City-wide totals and demand distribution |
| GET | `/api/dashboard/driver` | 👤 | Driver's active/recent bookings and spend |
| GET | `/api/admin/overview` | 🛡 | Command-center KPIs, per-facility state, recent bookings and events |
| GET | `/api/admin/occupancy` | 🛡 | `hours` → city and per-facility occupancy series |
| GET | `/api/admin/revenue` | 🛡 | `days` → daily and per-facility estimated revenue |
| GET | `/api/admin/reports` | 🛡 | `period=daily\|monthly`, `days` |
| GET | `/api/admin/reports/bookings.csv` | 🛡 | CSV export (filters as in `/api/bookings`) |
| GET / PUT | `/api/admin/settings` | 🛡 | Read / update `{values: {...}}` (validated) |

## Simulation

| Method | Path | Access | Description |
|---|---|---|---|
| GET | `/api/simulation/status` | 🛡 | Engine state and recent events |
| POST | `/api/simulation/start` | 🛡 | `{speed, scenario (normal\|rush_hour\|evening_exodus\|event_surge), seed, target_location_id?}` |
| POST | `/api/simulation/pause` · `/resume` | 🛡 | Engine control |
| POST | `/api/simulation/speed?value=` | 🛡 | 0.25–10× |
| POST | `/api/simulation/step?ticks=` | 🛡 | Run ticks synchronously |
| POST | `/api/simulation/reset` | 🛡 | Stop the engine and restore the seed dataset |
| POST | `/api/simulation/event` | 🛡 | `{event_type, location_id?, count?, percent?}` |
| GET | `/api/simulation/scenarios` | 🛡 | Available scenarios and run history |
| POST | `/api/simulation/scenario` | 🛡 | `{scenario_type, location_id?, drivers?, demand_increase_pct?, vehicles_leaving?, seed?, apply_to_live?}` |

## Geocoding (Geoapify proxy)

These need `PARKSMART_GEOAPIFY_API_KEY` in `backend/.env`. Without it they answer **503**. The key is used only server-side.

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/api/geo/status` | 🔓 | `{enabled, provider}`: whether address search is configured (never reveals the key) |
| GET | `/api/geo/autocomplete` | 🔑 | `text` (2–120 chars), optional `lat`, `lng` (bias), `limit` (1–10) → `{results: [{name, address, formatted, latitude, longitude, city, country_code}], attribution}` |
| GET | `/api/geo/reverse` | 🔑 | `lat`, `lng` → `{place, attribution}`; 404 if nothing found |

Upstream errors: an invalid key or unreachable service → 502, a free-tier rate limit → 429.

## Health

`GET /api/health` 🔓 → `{status, database, environment, model: {ready, version}, simulation}`

## Example

```bash
TOKEN=$(curl -s -X POST localhost:8000/api/auth/login -H "Content-Type: application/json" \
  -d '{"email":"driver@parksmart.ai","password":"Driver@123"}' | python -c "import sys,json;print(json.load(sys.stdin)['access_token'])")
curl "localhost:8000/api/ai/recommend?lat=13.0069&lng=76.0985&vehicle_type=car&arrival_in_min=20"
curl -X POST localhost:8000/api/bookings -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"slot_id":1,"booking_date":"2026-12-23","start_time":"10:00","end_time":"12:00"}'
```
