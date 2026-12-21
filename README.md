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

## AI comparison

Set `AI_PROVIDER=groq` and `GROQ_API_KEY` in `backend/.env` for Groq testing. The default Groq model is `openai/gpt-oss-120b`. To use OpenAI directly, set `AI_PROVIDER=openai`, `OPENAI_API_KEY` and a supported `OPENAI_MODEL` (default `gpt-4o-mini`). Restart the development server after editing the environment. The SDK selects the corresponding API endpoint and requires only the selected provider's key.

As a designer, upload two document versions, select the original and newer revisions under AI comparison, and choose **Compare versions**. Both providers receive the same structured-output prompt and schema. Before storing a change, the backend validates its shape and confirms the quoted passages and values against the corresponding original documents. Departmental impacts and actions are identified as inferred when appropriate. They remain pending human review.

Each version pair has one comparison record, which tracks its processing status, provider, model, token usage and any safe failure reason. Duplicate or concurrent requests for the same pair reuse the existing record. A failed or abandoned comparison can be retried without reuploading its documents. The provider request timeout is 45 seconds; successful results and their changes are committed together.

The regular integration suite mocks the AI transport so it can run without API keys or paid calls. For a live Groq check, compare the two exact Cedar Heights sample TXT files. Expect the entrance facade material, clubhouse area and sales gallery opening date to change, with the apartment mix unchanged. Groq is used for development testing; the assessment's requested direct OpenAI API is configurable when an approved key is provided.

## Review, approval and alerts

Sign in as Alpha Reviewer and open Cedar Heights. The pending queue includes the original and revised values, evidence, version pair and inferred department impacts. Select approve or reject, enter a review comment, and record the decision. Decision history identifies the reviewer, outcome, comment and timestamp. A final decision cannot be changed.

Approval publishes the change to the approved feed and creates one in-app alert per affected department. The status, decision and alerts are written in a single PostgreSQL transaction. Rejection records the decision without publishing the change or creating alerts. Concurrent decisions are rejected with HTTP 409 after the first succeeds.

Designer and Reviewer accounts can view approved changes for their projects. Marketing and Sales accounts receive only approved changes relevant to their own department within their organisation. Every role can receive alerts for its assigned department. Department alerts are available on the workspace and project screens. The seeded Marketing account can verify the department workflow. Sales is supported by the role model and exercised with a disposable account in the tests.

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

Phase 1 establishes the React and Express applications and a health check. Phase 2 adds the PostgreSQL schema, migrations, seed data and database connectivity. Phase 3 adds authentication, organisation-scoped project access and role-based permissions. Phase 4 adds TXT/PDF uploads, original content and version history. Phase 5 adds AI comparison, evidence validation, retry handling and pending changes. Phases 6 and 7 add reviewer decisions, approved changes and department alerts. Cloud deployment and final delivery follow in the next phase.
