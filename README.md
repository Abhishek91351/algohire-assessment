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

## Render + Vercel deployment

1. Push this project to a GitHub repository.
2. In Render, create a Blueprint from that repository and set `DATABASE_URL` to a managed PostgreSQL URL (for example, Neon). Set `WEB_ORIGIN` to the deployed Vercel URL.
3. In Vercel, import the same repository with the project root set to the repository root. Add `VITE_API_URL` set to the Render API URL, then deploy.
4. Redeploy the frontend after setting `VITE_API_URL`; Vite embeds it at build time.

Deployment cannot be completed until the source repository and provider account are connected. Do not put database credentials in source control.

## Test and scenarios

```bash
npm install
npm test
npm run scenario -- payment-retry 20261205
npm run load
```

The API exposes repeatable scenario commands under `/api/scenarios`.
