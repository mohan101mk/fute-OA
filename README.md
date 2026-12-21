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

Prisma defines the relational schema in `backend/prisma/schema.prisma`. Committed SQL migrations live in `backend/prisma/migrations`. The schema uses composite foreign keys to prevent records in different organisations from being linked. API requests are scoped to the authenticated user's organisation and checked against their role permissions.

Use `npm run db:migrate:dev -- --name <migration-name>` when developing schema changes, `npm run db:migrate` to apply committed migrations, and `npm run db:down` to stop the local container while preserving its data.

The seed command creates or updates the four fictional accounts and their two organisations and projects. Re-running the command updates test-account passwords to the configured seed values without duplicating records.

| Organisation | Email | Role | Password environment variable |
| --- | --- | --- | --- |
| Alpha | designer@alpha.example | Designer | `SEED_ALPHA_DESIGNER_PASSWORD` |
| Alpha | reviewer@alpha.example | Reviewer | `SEED_ALPHA_REVIEWER_PASSWORD` |
| Alpha | marketing@alpha.example | Marketing | `SEED_ALPHA_MARKETING_PASSWORD` |
| Beta | reviewer@beta.example | Reviewer | `SEED_BETA_REVIEWER_PASSWORD` |

The exact sample TXT documents are in `samples/`. The equivalent `alpha-cedar-heights-v2.pdf` is an additional text-based PDF fixture for testing mixed-format uploads.

## Authentication and access control

Sign in using the organisation slug (`alpha` or `beta`), an account email from the table above, and the corresponding local password. The application creates an eight-hour session, storing a hash of the random session token in PostgreSQL and sending the token in an HttpOnly, SameSite cookie. Signing out revokes the session. In production, the cookie is marked Secure and the application must be served over HTTPS.

`APP_ORIGIN` in `backend/.env` identifies the application's trusted origin (defaults to `http://127.0.0.1:5173`). Local development also accepts `http://localhost:5173` when using the default local origin; production requires the configured deployed HTTPS origin.

Backend project requests derive the organisation and role from the session. An unknown or cross-organisation project ID returns 404. A user who belongs to the project organisation but lacks a required permission receives 403. The frontend uses the account's permissions to display the relevant project panels.

## Document uploads and version history

Log in as the Alpha Designer, open Cedar Heights and select a TXT or text-based PDF file to upload. Limit each upload to 5 MB, UTF-8 text for TXT, and 100 pages for PDFs, with up to 200,000 extracted characters. Image-only, encrypted, unreadable and empty documents return validation errors.

Successful uploads keep the original bytes and extracted text. The server assigns the next project version number in a transaction that locks the project record. Designers and reviewers can inspect extracted text and download the original for any version belonging to their organisation.

The document integration tests use a disposable project, exercise concurrent uploads and verify that original document bytes match the downloads. They clean up the project and test sessions afterward.

## Verify

```sh
npm run typecheck
npm run build
npm run db:status
npm test
curl http://127.0.0.1:5173/api/health
curl http://127.0.0.1:5173/api/health/db
```

The backend build can also be run using `npm run start --workspace backend`.

The integration tests require the local database to be running, migrated and seeded. They exercise the actual Express routes and PostgreSQL sessions and clean up the sessions created by the tests.

## Project status

Phase 1 establishes the React and Express applications and a health check. Phase 2 adds the PostgreSQL schema, migrations, seed data and database connectivity. Phase 3 adds authentication, organisation-scoped project access and role-based permissions. Phase 4 adds TXT/PDF uploads, original content and version history. AI comparisons, approval decisions, alerts and cloud deployment follow in later phases.
