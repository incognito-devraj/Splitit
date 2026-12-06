# Splitit Project Overview

## Purpose

Splitit is a mobile-first shared-expense application aimed at PG/household groups. Members create or discover groups, record expenses against members and named guests, view net balances, and request settlements. The current source of truth is the TypeScript code in `frontend/` and `backend/`; this guide is based on the `main` tree inspected for the v1.0.0 release preparation.

## Architecture

```text
Browser (React 19, TanStack Start/Router, TanStack Query)
  └─ Axios API client → Express /api routes → controllers → services → Mongoose → MongoDB
```

- **Frontend:** Vite + TanStack Start/Router, React, React Query, Zustand auth state, Tailwind CSS, Radix/shadcn-style UI components, Recharts, Framer Motion. Routes are file-based under `frontend/src/routes/`; reusable screens/components are under `frontend/src/components/`.
- **Backend:** Node.js 20+, Express 4, TypeScript. Routers apply authentication, group context, role checks, rate limits and Zod validation; controllers translate HTTP requests; services contain application rules; Mongoose models persist data.
- **Database:** MongoDB through Mongoose. Group financial balances are calculated from active expenses, approved settlements and guest shares, rather than stored as balance records.
- **Authentication:** Google Identity Services ID token is verified by Google on the backend. The API issues a short-lived access JWT and rotating refresh JWT, with refresh records stored in MongoDB.
- **Deployment documented in `DEPLOY.md`:** frontend on Vercel, backend on Render, MongoDB Atlas. Runtime configuration is validated in `backend/src/config/env.ts` and frontend configuration in `frontend/src/lib/config.ts`.

## Main areas

1. Sign in, session refresh and profile.
2. Create/join/discover groups; switch between multiple groups; membership and administrator actions.
3. Expense entry, editing, soft deletion and audit history, including named non-account guests.
4. Balances, simplified debt suggestions and settlement request/approval/history.
5. Dashboard, monthly/category reporting, WhatsApp-ready summary, expense export and administrator clearing.
6. Group settings and member administration.

## Repository and release baseline

At audit start, `main` was clean and equal to `origin/main` at `0bde11de51dc24d7d3e169befbf662cb3227c123` (`feat: guest balance tracking with zero-sum guarantee`). The remote is `origin` at `https://github.com/incognito-devraj/Splitit.git`. No tags were present. See [KNOWN_ISSUES.md](KNOWN_ISSUES.md) for validation and release limitations.

## Source map

- Frontend routes: `frontend/src/routes/`
- Frontend API types and calls: `frontend/src/lib/api/endpoints.ts`
- Frontend API/session handling: `frontend/src/lib/api/client.ts`, `frontend/src/lib/auth.ts`
- Backend route/controller/service/model layers: `backend/src/{routes,controllers,services,models}/`
- Validators: `backend/src/validators/`
- Application startup and middleware: `backend/src/app.ts`, `backend/src/server.ts`
- Existing deployment/build guidance: `DEPLOY.md`, `SPLITO_BUILD_DOC.md`
