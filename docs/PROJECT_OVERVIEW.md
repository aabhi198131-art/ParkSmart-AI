# Project Overview — ParkSmart AI

**Tagline:** *Find Smart. Park Easy.*
**Context:** Smart City hackathon. This is a software prototype and is not production-ready.

## Problem

In dense city centres, much of the traffic is drivers circling for a space. Drivers can't see which facilities have room,
or will still have room when they arrive. Operators lack a single view of utilisation and demand. The result is wasted
time, fuel, emissions and congestion, while nearby facilities stay under-used.

## Solution

ParkSmart AI is a web platform for two user groups.

**Drivers**
- Search near a destination with filters for vehicle type, price, distance, EV charging and time window. Results appear as a list or on a map.
- See each facility's current availability and **ML forecasts for +15/+30/+60 minutes**, including an uncertainty band and trend.
- Get **explained recommendations**: a weighted score (availability 40%, distance 35%, price 25%) with a plain-language reason for each rank.
- **Arrival intelligence**: expected free spaces when you arrive, and the probability the facility is full by then.
- **Book a specific slot** in a visual slot grid. Bookings are confirmed server-side, and double booking is prevented.
- Manage bookings (active, history, cancel), vehicles and profile, and use a transparent savings estimator.

**Operators (admins)**
- Command center: live occupancy, demand distribution, revenue (demo amounts), recent bookings and events.
- CRUD for facilities, slots (bulk add, disable), bookings (confirm/cancel), and users (activate, change role).
- Demand intelligence: peak hours, weekday vs weekend, utilisation class per facility, trends, and estimated demand 60 minutes ahead.
- Daily and monthly reports with CSV export, and settings for scoring weights, thresholds and estimator assumptions.
- **Simulation engine**: software-generated entries, exits, reservations, demand shifts and closures, with start/pause/resume/step/speed/seed and an event history.
- **What-if simulator**: 6 scenarios comparing outcomes with and without AI guidance under stated assumptions.
- **Live Demo Guide**: a 10-step guided walkthrough that calls the real backend.

## What makes it "AI"

1. **Availability prediction:** a multi-output `RandomForestRegressor` trained on a time-aware split and evaluated honestly against two baselines.
2. **Recommendation engine:** explainable multi-criteria scoring that uses *predicted* availability at the driver's arrival time.
3. **Demand intelligence:** statistical analysis of history combined with forecasts.

## Honesty principles applied

- All demo data is labelled in the UI: the "DEMO DATA" badge, data notes on every page, and a `source` column on history and events.
- Model metrics are computed at training time and served from `model_metadata.json`. None are hard-coded. The UI says plainly that the model roughly matches the seasonal baseline.
- Simulated outcomes are badged "SIMULATED" and list their assumptions.
- No hardware integration is claimed or implemented.

## Users and roles

| Role | Can do |
|---|---|
| Visitor | Landing page, register, log in |
| Driver | Search, map, details, forecasts, recommendations, book/cancel, vehicles, profile, savings |
| Admin | Everything a driver can do, plus the admin console, CRUD, analytics, reports, simulation, settings and retraining |
