# 0002 — Next.js as the full-stack app, separate worker

**Status:** accepted (2026-12-03)

**Context:** The old app was a Vite SPA plus an Express API. Better Auth and server routes fit Next.js well.

**Decision:** `apps/web` (Next.js App Router) holds pages, REST API and auth. Slow work runs in `apps/worker`, which shares `packages/*`. pnpm monorepo, TypeScript everywhere.

**Consequences:** One web deploy, shared types. Modular monolith instead of microservices. React pinned to 19.1.1 (19.3 broke Next 15's router).
