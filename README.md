# Project Change Desk

An AI-assisted project change review application for fictional real-estate organisations.

## Development setup

Requires Node.js 22.12 or later, npm and Docker with Docker Compose for the local PostgreSQL database.

Copy `backend/.env.example` to `backend/.env`. Generate a local database password (for example, `openssl rand -hex 24`), use it in both `POSTGRES_PASSWORD` and `DATABASE_URL`, and set four distinct seed account passwords of at least 12 characters. The environment file is ignored by Git.

```sh
npm ci
npm run db:up
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev
```

- Frontend: http://127.0.0.1:5173
- Backend: http://127.0.0.1:3001
- Health endpoint: http://127.0.0.1:3001/api/health
- Database health endpoint: http://127.0.0.1:3001/api/health/db
- Local PostgreSQL: `127.0.0.1:5433` (persistent Docker volume)

Vite proxies `/api` requests to Express, so the frontend uses relative API URLs.

The default frontend proxy works with the default backend port. To override it, copy `frontend/.env.example` to `frontend/.env` and update the API proxy target.

## Database

Prisma defines the relational schema in `backend/prisma/schema.prisma`. Committed SQL migrations live in `backend/prisma/migrations`. The schema uses composite foreign keys to prevent records in different organisations from being linked. API-level tenant and role checks are implemented during the authentication phase.

Use `npm run db:migrate:dev -- --name <migration-name>` when developing schema changes, `npm run db:migrate` to apply committed migrations, and `npm run db:down` to stop the local container while preserving its data.

The seed command creates or updates the four fictional accounts and their two organisations and projects. Re-running the command updates test-account passwords to the configured seed values without duplicating records.

| Organisation | Email | Role | Password environment variable |
| --- | --- | --- | --- |
| Alpha | designer@alpha.example | Designer | `SEED_ALPHA_DESIGNER_PASSWORD` |
| Alpha | reviewer@alpha.example | Reviewer | `SEED_ALPHA_REVIEWER_PASSWORD` |
| Alpha | marketing@alpha.example | Marketing | `SEED_ALPHA_MARKETING_PASSWORD` |
| Beta | reviewer@beta.example | Reviewer | `SEED_BETA_REVIEWER_PASSWORD` |

The exact sample TXT documents are in `samples/` and are ready for the document-upload phase.

## Verify

```sh
npm run typecheck
npm run build
npm run db:status
curl http://127.0.0.1:5173/api/health
curl http://127.0.0.1:5173/api/health/db
```

The backend build can also be run using `npm run start --workspace backend`.

## Project status

Phase 1 establishes the React and Express applications and a health check. Phase 2 adds the PostgreSQL schema, migrations, seed data and database connectivity. Authentication, document workflows, AI providers and deployment are planned for subsequent phases.
