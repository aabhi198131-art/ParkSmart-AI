# Database Design

SQLite in demo mode (`backend/data/parksmart.db`, WAL journal, `busy_timeout`, `foreign_keys=ON`). All access goes through
SQLAlchemy 2 ORM models in `backend/app/models.py`. Switching to PostgreSQL only requires changing `PARKSMART_DATABASE_URL`.

## Entity relationships

```
users 1─* vehicles
users 1─* bookings *─1 parking_slots *─1 parking_locations
bookings *─0..1 vehicles
parking_locations 1─* parking_history
parking_locations 1─* parking_events *─0..1 parking_slots
parking_locations 1─* prediction_history
simulation_scenarios          (stand-alone log of what-if runs)
system_configuration          (key → JSON value)
```

## Tables

### users
| Column | Type | Notes |
|---|---|---|
| id | int PK | |
| full_name | varchar(120) | |
| email | varchar(255) | unique, indexed |
| phone | varchar(20) | nullable |
| password_hash | varchar(255) | bcrypt (plain-text passwords are never stored) |
| role | varchar(20) | `driver` \| `admin` (CHECK) |
| is_active | bool | deactivated users cannot log in |
| is_demo | bool | demo-seeded accounts |
| created_at | datetime | |

### vehicles
id, user_id → users (CASCADE), vehicle_type (`car|bike|ev`, CHECK), vehicle_number (unique per user), nickname, created_at.

### parking_locations
| Column | Notes |
|---|---|
| id, name (unique), address, city | |
| latitude, longitude | illustrative demo coordinates |
| total_capacity | kept in sync with the slot count (CHECK ≥ 0) |
| hourly_price, bike_hourly_price | INR demo prices (CHECK ≥ 0) |
| opening_time, closing_time | `00:00–23:59` = 24 h |
| vehicle_types | e.g. `car,bike` |
| ev_charging, ev_charger_status | `operational \| maintenance \| none` |
| status | `active \| closed \| maintenance` |
| category | demand-profile category (business, mall, commuter, station, retail, general) |
| is_demo, created_at | |

### parking_slots
id, location_id → parking_locations (CASCADE), slot_number (unique per location, e.g. `C-01`, `B-03`, `E-02`),
vehicle_type (`car|bike|ev`), status (`available|occupied|reserved|disabled`, CHECK), created_at, updated_at.

### bookings
| Column | Notes |
|---|---|
| id, booking_reference | unique, e.g. `PS261222-UXLXW` |
| user_id, location_id, slot_id, vehicle_id | FKs (vehicle nullable, SET NULL) |
| vehicle_type | |
| booking_date, start_time, end_time | CHECK `end_time > start_time` |
| duration (h), hourly_price, total_price | estimated demo amounts; no payment is taken |
| status | `pending \| confirmed \| cancelled \| completed \| expired` |
| source | `user \| simulation \| seed` |
| created_at, cancelled_at | |

Index `ix_booking_slot_date (slot_id, booking_date)` supports the overlap check.

### parking_history
Occupancy time series used for training and analytics: location_id, timestamp, total_capacity, occupied_count,
available_count, arrivals, departures, and **source** (`synthetic | live`). Index `(location_id, timestamp)`.

### parking_events
location_id, slot_id (nullable), event_type (`vehicle_entry, vehicle_exit, reservation, cancellation, demand_increase,
demand_decrease, facility_unavailable, facility_available, booking_*`, …), timestamp, **source**
(`simulation | user | admin | seed | system`), details.

### prediction_history
location_id, prediction_horizon (min), predicted_occupied, predicted_available, model_version, created_at.
Written at most every 5 minutes per facility.

### simulation_scenarios
scenario_name, scenario_type, parameters (JSON), result (JSON), created_at.

### system_configuration
configuration_key (unique), configuration_value (JSON), updated_at. Holds recommendation weights, demand thresholds,
max search distance, availability saturation, savings assumptions, simulation seed and pending-booking expiry.

## Seed data (demo mode)

| Item | Count |
|---|---|
| Facilities | 7 fictional facilities in Hassan, Karnataka (City Centre, B M Road Mall, Bus Stand, Railway Station, Racecourse Road, Market, Salagame Road Shopping) |
| Slots | 126 (car, bike and EV bays) |
| Parking history | ≈ 28,000 synthetic rows (42 days × 96 slots/day × 7 facilities, 15-minute grid) |
| Users | 1 admin, 3 drivers, 1 simulation bot |
| Bookings | ≈ 177 past and upcoming bookings plus one active booking |
| Destinations | 12 Hassan landmarks (OpenStreetMap coordinates via Geoapify) for the destination picker |

Seeding is idempotent and deterministic (seed 42). `reset_demo` drops and recreates all tables, then reseeds.
