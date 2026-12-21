# Project Change Desk

An AI-assisted project change review application for fictional real-estate organisations.

## Development setup

Requires Node.js 22.12 or later and npm.

```sh
npm ci
npm run dev
```

- Frontend: http://127.0.0.1:5173
- Backend: http://127.0.0.1:3001
- Health endpoint: http://127.0.0.1:3001/api/health

Vite proxies `/api` requests to Express, so the frontend uses relative API URLs.

The defaults work without environment files. To override them, copy `backend/.env.example` to `backend/.env` and `frontend/.env.example` to `frontend/.env`. If you change the backend port, update the frontend's API proxy target as well.

## Verify

```sh
npm run typecheck
npm run build
curl http://127.0.0.1:5173/api/health
```

The backend build can also be run using `npm run start --workspace backend`.

## Project status

Phase 1 establishes the React and Express applications and a health check. Database persistence, authentication, document workflows, AI providers and deployment are planned for subsequent phases.
