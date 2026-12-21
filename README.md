# Project Change Desk

An AI-assisted project change review application for fictional real-estate organisations.

- Live demo: [Project Change Desk](https://project-change-desk-y02z.onrender.com/)
- Source repository: [mohan101mk/fute-OA](https://github.com/mohan101mk/fute-OA)
- Access: choose one of six seeded synthetic demo accounts on the sign-in screen. The public demo selector can be disabled with `DEMO_CREDENTIALS_ENABLED=false`.

## Development setup

Requires Node.js 22.12 or later, npm and Docker with Docker Compose for the local PostgreSQL database.

Copy `backend/.env.example` to `backend/.env`. Generate a local database password (for example, `openssl rand -hex 24`), use it in both `POSTGRES_PASSWORD` and `DATABASE_URL`, and set six distinct seed account passwords of at least 12 characters. The environment file is ignored by Git.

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

The seed command creates or updates the six fictional accounts and their two organisations and projects. Re-running the command updates test-account passwords to the configured seed values without duplicating records.

| Organisation | Email | Role | Password environment variable |
| --- | --- | --- | --- |
| Alpha | designer@alpha.example | Designer | `SEED_ALPHA_DESIGNER_PASSWORD` |
| Alpha | reviewer@alpha.example | Reviewer | `SEED_ALPHA_REVIEWER_PASSWORD` |
| Alpha | marketing@alpha.example | Marketing | `SEED_ALPHA_MARKETING_PASSWORD` |
| Beta | designer@beta.example | Designer | `SEED_BETA_DESIGNER_PASSWORD` |
| Beta | reviewer@beta.example | Reviewer | `SEED_BETA_REVIEWER_PASSWORD` |
| Beta | marketing@beta.example | Marketing | `SEED_BETA_MARKETING_PASSWORD` |

The exact sample TXT documents are in `samples/`. The equivalent `alpha-cedar-heights-v2.pdf` is an additional text-based PDF fixture for testing mixed-format uploads.

## Authentication and access control

For the assessment demo, the sign-in selector fills the chosen organisation, email and password. It is opt-in and serves only the explicitly configured synthetic seed accounts, never the database URL or AI API key. All account operations still require the usual server-validated session and role permissions. Sign in manually using the organisation slug (`alpha` or `beta`), an account email from the table above, and the corresponding local password. The application creates an eight-hour session, storing a hash of the random session token in PostgreSQL and sending the token in an HttpOnly, SameSite cookie. Signing out revokes the session. In production, the cookie is marked Secure and the application must be served over HTTPS.

`APP_ORIGIN` in `backend/.env` identifies the application's trusted origin (defaults to `http://127.0.0.1:5173`). Local development also accepts `http://localhost:5173` when using the default local origin; production requires the configured deployed HTTPS origin.

Backend project requests derive the organisation and role from the session. An unknown or cross-organisation project ID returns 404. A user who belongs to the project organisation but lacks a required permission receives 403. The frontend uses the account's permissions to display the relevant project panels.

## Document uploads and version history

Log in as the Alpha Designer, open Cedar Heights and select a TXT or text-based PDF file to upload. Limit each upload to 5 MB, UTF-8 text for TXT, and 100 pages for PDFs, with up to 200,000 extracted characters. Image-only, encrypted, unreadable and empty documents return validation errors.

Successful uploads keep the original bytes and extracted text. The server assigns the next project version number in a transaction that locks the project record. Designers and reviewers can inspect extracted text and download the original for any version belonging to their organisation.

The document integration tests use a disposable project, exercise concurrent uploads and verify that original document bytes match the downloads. They clean up the project and test sessions afterward.

## AI comparison

Set `AI_PROVIDER=groq` and `GROQ_API_KEY` in `backend/.env` for Groq testing. The default Groq model is `openai/gpt-oss-120b`. To use OpenAI directly, set `AI_PROVIDER=openai`, `OPENAI_API_KEY` and a supported `OPENAI_MODEL` (default `gpt-6-luna`). Restart the development server after editing the environment. The SDK selects the corresponding API endpoint and requires only the selected provider's key.

As a designer, upload two document versions, select the original and newer revisions under AI comparison, and choose **Compare versions**. Both providers receive the same structured-output prompt and schema. Before storing a change, the backend validates its shape and confirms the quoted passages and values against the corresponding original documents. Departmental impacts and actions are identified as inferred when appropriate. They remain pending human review.

Each version pair has one comparison record, which tracks its processing status, provider, model, token usage and any safe failure reason. Duplicate or concurrent requests for the same pair reuse the existing record. A failed or abandoned comparison can be retried without reuploading its documents. The provider request timeout is 45 seconds; successful results and their changes are committed together.

The regular integration suite mocks the AI transport so it can run without API keys or paid calls. For a live Groq check, compare the two exact Cedar Heights sample TXT files. Expect the entrance facade material, clubhouse area and sales gallery opening date to change, with the apartment mix unchanged. Groq is used for development testing; the assessment's requested direct OpenAI API is configurable when an approved key is provided.

## Review, approval and alerts

Sign in as Alpha Reviewer. The workspace Department alerts section includes pending reviews for all projects in the organisation; expand one to review and record a decision without opening the project. The project-specific queue is also available in Cedar Heights. The pending queue includes the original and revised values, evidence, version pair and inferred department impacts. Select approve or reject, enter a review comment, and record the decision. Decision history identifies the reviewer, outcome, comment and timestamp. A final decision cannot be changed.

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

## Cloud deployment

The repository includes [render.yaml](render.yaml) for a single Render Free Node web service in Singapore. Use a separate Neon Free PostgreSQL 16 database in AWS Singapore and a direct TLS connection string. This keeps development data on the local Docker database and the cloud assessment environment independent.

1. Create a dedicated Neon project on its Free plan. Copy the direct database connection string with TLS enabled (disable the pooler in the connection dialog). Use `DATABASE_URL` only as a server-side secret.
2. Connect this Git repository to Render and create a Blueprint using `render.yaml`. Select the Free compute plan. Supply `DATABASE_URL` and the agreed restricted `GROQ_API_KEY` in Render's environment configuration. Render creates six independent seed passwords. The Blueprint enables the public demo selector because the cloud assessment uses synthetic data.
3. Render installs dependencies, generates Prisma Client and builds React and Express. Its startup command applies committed migrations and seeds the fictional organisations and test accounts, then starts the Node server. Seed and migration commands are repeatable against the dedicated demo database.
4. Verify the public HTTPS URL, `/api/health` and `/api/health/db`. Sign in using the cloud seed passwords obtained directly from Render's environment settings. Share them securely for the assessment.
5. To switch to direct OpenAI, configure `AI_PROVIDER=openai`, `OPENAI_API_KEY` and a supported structured-output model in the server environment. Redeploy and verify the same synthetic comparison. Keep provider settings aligned with the Blueprint when syncing.

Production automatically uses Render's `PORT` and `RENDER_EXTERNAL_URL`; an explicit `APP_ORIGIN` overrides the latter for a custom HTTPS domain. `NODE_ENV=production` activates secure session cookies and serves the React build from Express. `HOST` defaults to `0.0.0.0` in production. The cloud service's filesystem is ephemeral; original uploaded bytes are persisted in Neon.

For a local production-mode smoke test, run the build and then set `NODE_ENV=production`, `HOST=127.0.0.1`, a spare `PORT`, and an HTTPS `APP_ORIGIN` before starting the backend. Use the HTTP health endpoint to verify serving the built files; browser sign-in requires HTTPS with a Secure cookie.

### Operating cost estimates

The Render and Neon Free plans have no monthly charge within their limits. Render's free service sleeps after inactivity, so open the demo URL before the live assessment. Neon suspends compute when idle and resumes on demand. Review the providers' current quotas and billing settings before submitting.

- [Render Free](https://render.com/docs/free) and [Neon plan allowances](https://neon.com/docs/introduction/plans).
- Groq GPT-OSS 120B rates checked 21 December 2026: USD $0.33 per million input tokens and $0.71 per million output tokens. One locally verified Cedar Heights comparison recorded 764 input and 916 output tokens, approximately $0.00090 at those standard rates. 100 equivalent comparisons would cost approximately $0.09 at those rates. [Groq model pricing](https://console.groq.com/docs/model/openai/gpt-oss-120b)
- OpenAI GPT-6 Luna standard short-context rates: $0.10 per million input tokens and $0.50 per million output tokens. The same token counts would be approximately $0.00053, illustrative only because token consumption varies by model. [OpenAI model pricing](https://developers.openai.com/api/docs/models/gpt-6-luna)

## Live demonstration

1. Explain the shared frontend, API, tenant-scoped schema and session cookies.
2. Sign in as Alpha Designer, upload the two Cedar Heights samples, compare versions, and inspect the three pending changes with evidence.
3. Sign in as Alpha Reviewer, approve one change with a comment, and reject another.
4. Sign in as Alpha Marketing and open the department alert and approved-changes feed.
5. Obtain the Alpha project ID from the signed-in project's API response. As Beta Reviewer, request `/api/projects/<alpha-project-id>` and demonstrate HTTP 404; attempt a decision as Alpha Designer and demonstrate HTTP 403.
6. Demonstrate a small code change selected by the interviewer and run its relevant test. Explain how to onboard another organisation by adding its organisation, project and user records using the existing schema and seed configuration.

## Known limitations and AI assistance

- The application supports plain UTF-8 TXT and text-based PDF only. Scanned PDFs require OCR outside this assignment.
- Source quotation checks establish that cited values occur in the documents. Department impact and inferred absence still require human judgment. Model completeness and semantic correctness cannot be guaranteed by quotation matching alone.
- Comparisons run synchronously with a 45-second provider timeout and can be retried after failures. There is no background queue or external notification delivery.
- The demo supports seeded test accounts and department-based access. Production onboarding, password reset, SSO, central audit export and long-term backup policies would need additional work.
- Direct OpenAI live verification requires an approved OpenAI API key. The provider adapter is covered by mocked transport tests. A live Groq comparison using the exact synthetic samples was verified locally.
- The free deployment plans are appropriate for a temporary assessment and have cold starts and resource limits.

Estimated development time reported by the candidate: approximately **4 hours**. AI assistance from Codex was used for architecture planning, implementation, debugging, test creation, verification and documentation. The project uses React, Tailwind CSS, Express, Prisma, PostgreSQL, bcryptjs, Multer, PDF.js, Zod, the OpenAI Node SDK, Vitest, Supertest and Fontsource fonts. Dependency licences are available in the corresponding packages. The candidate is responsible for understanding and demonstrating the submission. The FUTÉ logo is sourced from the [official company website](https://futeservices.com/logo.png) for this assessment.

## Project status

The application is deployed to Render Free with PostgreSQL 16 on Neon Free. The local suite passed all 31 tests, TypeScript checks and the production build. Cloud verification on 21 December 2026 confirmed:

- Both health endpoints returned HTTP 200, both committed migrations applied, and the four original seed accounts signed in with Secure, HttpOnly, SameSite cookies. Two additional Beta accounts (Designer and Marketing) were added afterward, bringing the seeded demo set listed above to six.
- The exact Cedar Heights V1 TXT and equivalent V2 PDF uploaded as separate versions; downloaded originals matched the input bytes. An unsupported extension returned HTTP 415.
- A live Groq GPT-OSS 120B comparison returned exactly the expected facade, clubhouse area and gallery opening changes with source evidence. Reported usage was 768 input and 1,219 output tokens (approximately $0.00112 at the published rates). Resubmitting the same version pair reused the comparison.
- Reviewer approval and rejection recorded comments and timestamps. Marketing received the approved facade alert, and the Design alert was also available to the Designer. Pending and rejected changes were absent from the approved feed.
- Direct cross-tenant requests returned HTTP 404, non-reviewers attempting a decision received HTTP 403, and duplicate review decisions received HTTP 409. Signing out revoked each test session.
- The cloud login and project pages rendered successfully, including the Marketing view at mobile width.

The deployed Cedar Heights project retains this synthetic demonstration data: the facade is approved, the gallery date is rejected, and the clubhouse area is pending. The reviewer can approve the remaining change, or the designer can upload a fresh pair of sample briefs and run another comparison for a new walkthrough. Beta remains a separate project.

Direct OpenAI live verification is pending an approved OpenAI API key. The repository contains the complete source, schema migrations, synthetic fixtures, tests and deployment configuration. The candidate should share the cloud demo URL and GitHub link with the assessment team.
