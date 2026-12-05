# ParikshaHub

A full-stack recruitment examination platform built for the Algohire take-home assessment.

## Run locally

Requirements: Docker (runtime only) and 8 GB RAM.

```bash
docker compose up --build
```

Open `http://localhost:5173`. Demo accounts are represented by role switching in the top bar.

API health: `http://localhost:4000/api/health`

## External storage

The application is designed around external adapters:

- PostgreSQL: set `DATABASE_URL` to Neon or Supabase in production.
- Redis: set `REDIS_URL`.
- RabbitMQ: set `BROKER_URL`.
- S3-compatible object storage: set `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY`, and `S3_SECRET_KEY`.
- Local Docker Compose is provided only as a repeatable development fallback.

## Render deployment

1. Push this project to a GitHub repository.
2. In Render, create a Blueprint from that repository.
3. Use a managed PostgreSQL URL (for example, Neon) for `DATABASE_URL`. Enter it in Render's secret field only; never commit it.
4. The Blueprint creates the API and static frontend together, wiring API origin and frontend API URL.

The API and Neon database are configured for Singapore to keep their connection latency low. Render's free web service may sleep when idle.

## Test and scenarios

```bash
npm install
npm test
npm run scenario -- payment-retry 20261205
npm run load
```

The API exposes repeatable scenario commands under `/api/scenarios`.
