# Future Enhancements

Listed roughly in the order they would be needed to move from prototype to pilot.

## Data and integration
- **Real occupancy feeds**: integrate operator systems, sensor gateways or camera analytics through an ingestion API that writes `parking_events` / `parking_history` with `source='sensor'`. This prototype deliberately contains no hardware code.
- Partner APIs for facility metadata, pricing and opening hours.
- Collect real history and **re-evaluate the model on real data** before making any accuracy claim.

## AI
- Add exogenous features: weather, holidays, local events and traffic.
- Compare against gradient boosting and probabilistic models (quantile regression) for calibrated uncertainty.
- Monitor for drift and retrain on a schedule. A/B test the recommendation weights.
- Personalise recommendations (walking tolerance, price sensitivity) with user consent.

## Product
- Payments with an Indian payment gateway, refunds and invoices.
- Email/SMS/push notifications (booking reminders, "your facility is filling up").
- Real routing and travel times from an OSRM or OpenRouteService instance (free, self-hostable) instead of straight-line estimates.
- QR-code entry passes; operator check-in/check-out screens.
- Multi-city support, operator self-service onboarding and multilingual UI.
- PWA and offline support for the driver app.

## Platform
- PostgreSQL in production, Alembic migrations, connection pooling.
- Move background jobs to a scheduler or queue (e.g. APScheduler/Celery with Redis), and run multiple API workers.
- Refresh tokens, password reset, rate limiting, audit log, and admin two-factor authentication.
- Observability: structured logs, metrics, tracing, uptime checks.
- CI pipeline running pytest, Vitest, type check, lint and a committed Playwright E2E suite.
- Containerised deployment (Docker Compose) behind HTTPS.
