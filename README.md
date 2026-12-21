# Project Change Desk

AI-assisted design-change review workspace for multi-tenant real-estate organisations. Upload versioned briefs, compare revisions with source-quoted evidence, review changes with human approval, and alert affected departments.

**[Live Demo](https://project-change-desk-y02z.onrender.com/)** · **[API Health](https://project-change-desk-y02z.onrender.com/api/health)** · **[DB Health](https://project-change-desk-y02z.onrender.com/api/health/db)** · **[Source Code](https://github.com/mohan101mk/fute-OA)**

> **Stack:** React · TypeScript · Tailwind CSS · Express · Prisma · PostgreSQL 16 · OpenAI SDK (Groq / OpenAI) · Vitest · Render & Neon

---

## Highlights

- **Strict tenant isolation:** Shared React/Express/PostgreSQL app where Alpha and Beta are isolated via `organizationId`, composite foreign keys, and server-verified sessions (`404` across tenants, `403` without permission).
- **Traceable document versions:** Upload UTF-8 `.txt` or text-based `.pdf` briefs; original bytes, extracted text, and sequential version numbers are preserved transactionally.
- **Evidence-checked AI comparison:** Supports **Groq** (`openai/gpt-oss-120b`) and **OpenAI** (`gpt-6-luna`) with structured JSON output validated against the source documents.
- **Transactional review & alerts:** Approving a change atomically updates status, logs the reviewer's decision, and notifies affected departments; duplicate decisions return `409`.

---

## Quick Start

**Prerequisites:** Node.js `>=22.12`, npm, and Docker with Docker Compose.

1. Copy `backend/.env.example` to `backend/.env`.
2. Generate a DB password (e.g. `openssl rand -hex 24`) for both `POSTGRES_PASSWORD` and `DATABASE_URL`, and set six distinct seed passwords (12+ characters).
3. Run:

```sh
npm ci
npm run db:up
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev
```

| Service | Local URL |
| --- | --- |
| Frontend (Vite, proxies `/api`) | http://127.0.0.1:5173 |
| Backend API | http://127.0.0.1:3001 |
| Health / DB Health | `/api/health` · `/api/health/db` |
| PostgreSQL (Docker volume) | `127.0.0.1:5433` |

To override the Vite proxy target, copy `frontend/.env.example` to `frontend/.env`.

---

## Demo Accounts

The sign-in page includes an opt-in selector for these six synthetic accounts (disable with `DEMO_CREDENTIALS_ENABLED=false`). Every action still uses standard server-validated sessions and role permissions.

| Organisation | Email | Role | Password env var |
| --- | --- | --- | --- |
| Alpha (`alpha`) | `designer@alpha.example` | Designer | `SEED_ALPHA_DESIGNER_PASSWORD` |
| Alpha (`alpha`) | `reviewer@alpha.example` | Reviewer | `SEED_ALPHA_REVIEWER_PASSWORD` |
| Alpha (`alpha`) | `marketing@alpha.example` | Marketing | `SEED_ALPHA_MARKETING_PASSWORD` |
| Beta (`beta`) | `designer@beta.example` | Designer | `SEED_BETA_DESIGNER_PASSWORD` |
| Beta (`beta`) | `reviewer@beta.example` | Reviewer | `SEED_BETA_REVIEWER_PASSWORD` |
| Beta (`beta`) | `marketing@beta.example` | Marketing | `SEED_BETA_MARKETING_PASSWORD` |

Sample briefs are in `samples/` (`alpha-cedar-heights-v1.txt`, `alpha-cedar-heights-v2.txt`, `alpha-cedar-heights-v2.pdf`, `beta-maple-court-v1.txt`). Re-running `npm run db:seed` updates passwords in place without duplicating records.

---

## Architecture

The same React frontend, Express API and PostgreSQL database serve Alpha and Beta. A public HTTPS URL serves the built frontend and API together; all application data routes require a session.

```mermaid
flowchart LR
    A["Alpha users"] --> UI["React workspace"]
    B["Beta users"] --> UI
    UI -->|"Same-origin HTTP + session cookie"| API["Express API · authentication, roles, tenant scope"]
    API --> DOC["Document uploads and version history"]
    API --> COMP["AI comparison and evidence validation"]
    API --> REV["Review, approval and department alerts"]
    DOC --> DB[("PostgreSQL")]
    COMP --> DB
    REV --> DB
    API --> DB
    COMP -->|"Structured JSON"| AI["Groq or OpenAI"]
```

The database relationship structure is below. Tenant-owned records carry `organizationId` and use composite foreign keys so cross-tenant relationships cannot be created accidentally. The application also verifies tenant membership for every project endpoint.

```mermaid
erDiagram
    Organization ||--o{ User : has
    Organization ||--o{ Project : owns
    User ||--o{ Session : signs_in
    Project ||--o{ DocumentVersion : contains
    User ||--o{ DocumentVersion : uploads
    Project ||--o{ Comparison : compares
    DocumentVersion ||--o{ Comparison : original
    DocumentVersion ||--o{ Comparison : revised
    Comparison ||--o{ Change : detects
    Change ||--o| ReviewDecision : receives
    User ||--o{ ReviewDecision : records
    Change ||--o{ Alert : triggers
```

---

## How It Works

| Area | Key Details |
| --- | --- |
| **Auth & Security** | 8-hour hashed sessions in PostgreSQL via `HttpOnly`, `SameSite` cookies (`Secure` in production). Logout revokes the session. `APP_ORIGIN` enforces trusted origin (`http://127.0.0.1:5173` / `localhost:5173` locally, HTTPS in prod). |
| **Document Versions** | Max **5 MB**, UTF-8 `.txt` or text-based `.pdf` (≤100 pages, ≤200,000 chars). Empty, encrypted, unreadable, or image-only PDFs are rejected. Version numbers lock the project row transactionally; original files remain downloadable. |
| **AI Comparison** | Configure `AI_PROVIDER=groq` (`GROQ_API_KEY`, default `openai/gpt-oss-120b`) or `AI_PROVIDER=openai` (`OPENAI_API_KEY`, default `gpt-6-luna`). Same structured prompt/schema for both; quotes and values are checked against source docs. One record per version pair with token tracking, 45 s timeout, and retry on failure. |
| **Review & Alerts** | Reviewers approve/reject with a required comment (final, immutable). Approval writes status + `ReviewDecision` + one `Alert` per affected department in a single PostgreSQL transaction; concurrent decisions return `409`. Pending reviews also surface inside the workspace Department Alerts panel. |

**Role visibility:** Designers and Reviewers see project approved changes; Marketing and Sales receive only approved changes for their own department (Sales is supported by the schema and covered with a disposable test account).

---

## Verify Locally

```sh
npm run typecheck
npm run build
npm run db:status
npm test
curl http://127.0.0.1:5173/api/health
curl http://127.0.0.1:5173/api/health/db
```

Integration tests require local PostgreSQL running, migrated, and seeded. AI transport is mocked in the test suite so no API keys or paid calls are needed; test sessions and disposable fixtures are cleaned up automatically. For a live Groq check, compare the two Cedar Heights `.txt` samples (expect changes to entrance facade material, clubhouse area, and sales gallery opening date, with apartment mix unchanged).

<details>
<summary><strong>Database migration commands</strong></summary>

- Create a migration: `npm run db:migrate:dev -- --name <migration-name>`
- Apply committed migrations: `npm run db:migrate`
- Stop local container (keeps data): `npm run db:down`
- Start compiled backend directly: `npm run start --workspace backend`

</details>

---

## Cloud Deployment & Costs

Deployed via [render.yaml](render.yaml) on **Render Free** (Node web service, Singapore) + **Neon Free** (PostgreSQL 16, AWS Singapore) as a single origin serving both React and Express.

<details>
<summary><strong>Deployment steps (Render + Neon)</strong></summary>

1. Create a Neon Free PostgreSQL 16 project and copy the **direct** TLS connection string (disable the pooler). Store it only as server-side `DATABASE_URL`.
2. Connect this repo to Render and create a Blueprint from `render.yaml` on the Free plan. Provide `DATABASE_URL` and `GROQ_API_KEY`; Render generates the six seed passwords and enables the demo selector.
3. Build runs `npm ci`, Prisma generation, and React/Express builds. Startup applies migrations, seeds synthetic organisations/accounts, and starts Express.
4. Verify `/`, `/api/health`, and `/api/health/db`. Retrieve cloud seed passwords from Render's environment settings.
5. To switch to direct OpenAI, set `AI_PROVIDER=openai`, `OPENAI_API_KEY`, and a supported structured-output `OPENAI_MODEL`, then redeploy.

`NODE_ENV=production` enables Secure cookies, binds `HOST=0.0.0.0`, and serves `frontend/dist` from Express using Render's `PORT` and `RENDER_EXTERNAL_URL` (override with `APP_ORIGIN` for a custom HTTPS domain). Original uploaded bytes are stored in Neon, not the ephemeral filesystem.

For a local production-mode smoke test, build and run with `NODE_ENV=production`, `HOST=127.0.0.1`, a spare `PORT`, and an HTTPS `APP_ORIGIN` (HTTP health endpoints work locally; browser sign-in requires HTTPS).

</details>

**Cost estimates** (free tiers sleep/suspend when idle — wake the app before a live demo):

| Provider / Model | Checked Rates (per 1M tokens) | Est. / Cedar Heights Comparison | Est. / 100 Comparisons |
| --- | --- | --- | --- |
| [Groq · GPT-OSS 120B](https://console.groq.com/docs/model/openai/gpt-oss-120b) *(21 Dec 2026)* | $0.33 in · $0.71 out | ~$0.00090 *(764 in / 916 out local)* | ~$0.09 |
| [OpenAI · GPT-6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna) *(illustrative)* | $0.10 in · $0.50 out | ~$0.00053 *(same token counts)* | ~$0.05 |

See [Render Free](https://render.com/docs/free) and [Neon plan allowances](https://neon.com/docs/introduction/plans) for current limits.

---

## Live Demonstration Flow

1. Walk through the shared frontend/API, tenant-scoped schema, and session cookies.
2. Sign in as **Alpha Designer**, upload both Cedar Heights samples, run AI comparison, and show the three pending changes with evidence.
3. Sign in as **Alpha Reviewer**, approve one change with a comment and reject another.
4. Sign in as **Alpha Marketing** to show the approved-changes feed and department alert.
5. Demonstrate enforcement: as **Beta Reviewer**, request `/api/projects/<alpha-project-id>` → `404`; as **Alpha Designer**, attempt a review decision → `403`.
6. Apply a small interviewer-chosen code change and run its targeted test; outline onboarding a new organisation via seed/schema records.

---

## Project Status

- **Local suite:** 31/31 tests, TypeScript checks, and production build passed.
- **Cloud verification (21 Dec 2026 on Render Free + Neon Free):**
  - `/api/health` and `/api/health/db` returned `200`; committed migrations applied.
  - The four original seed accounts signed in with `Secure`, `HttpOnly`, `SameSite` cookies. Beta Designer and Beta Marketing were added afterward, bringing the demo set to six.
  - Cedar Heights V1 `.txt` and V2 `.pdf` uploaded and downloaded byte-for-byte; unsupported extension returned `415`.
  - Live Groq GPT-OSS 120B comparison returned the exact three expected changes with evidence (`768` input / `1,219` output tokens, ~$0.00112). Re-running the pair reused the existing comparison.
  - Approve/reject recorded comments and timestamps; Marketing and Design alerts worked; pending/rejected items stayed out of approved feeds.
  - Cross-tenant `404`, non-reviewer `403`, duplicate decision `409`, logout revocation, and mobile Marketing layout all verified.
- **Pre-seeded cloud state:** Cedar Heights keeps facade (approved), gallery date (rejected), and clubhouse area (pending); Beta remains separate. Direct OpenAI live verification is pending an approved key.

---

## Limitations & AI Assistance

- Supports plain UTF-8 `.txt` and text-based `.pdf` only (no OCR for scanned PDFs).
- Quote matching proves cited passages exist in the source text; completeness and inferred impacts still require human review.
- Comparisons run synchronously (45 s timeout) with no background queue or external email/webhook notifications.
- Demo-grade auth only — production onboarding, password reset, SSO, audit export, and backup policies are out of scope.
- Direct OpenAI adapter is covered by mocked tests; live OpenAI testing awaits an approved API key.
- Free tiers carry cold starts and resource limits.

**Development time:** ~4 hours. AI assistance from Codex was used for architecture planning, implementation, debugging, tests, verification, and documentation. Key packages: React, Tailwind CSS, Express, Prisma, PostgreSQL, bcryptjs, Multer, PDF.js, Zod, OpenAI Node SDK, Vitest, Supertest, and Fontsource. Dependency licences are in each package. The FUTÉ logo is sourced from the [official company website](https://futeservices.com/logo.png) for this assessment.
