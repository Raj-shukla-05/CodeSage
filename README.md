# CodeSage

AI code reviews that you can trust. Paste a snippet or connect GitHub, and CodeSage finds bugs, security and performance issues with severity, exact lines and suggested fixes.

It is not hosted yet; billing comes after launch. See [CHANGELOG.md](CHANGELOG.md) for what works today and [docs/architecture.md](docs/architecture.md) for how it fits together.

## Features today

- Paste-code reviews that run in the background with live progress
- Team workspaces with roles and invites; personal workspace for everyone
- Sign in with email or GitHub; email verification and password reset
- Overview dashboard, review history, notifications (in-app + email)
- Per-workspace review preferences, rate limits per plan
- Ask the code: questions about a public repository, answered with links to the exact lines
- GitHub App: automatic pull request reviews with evidence-checked comments, one-click fixes and a check run; preview first or post automatically
- Reviews of public repositories also read the code around a change: who calls it, and who still uses a name it removes
- Scanners: leaked passwords and keys, packages with known security holes, a few linter rules
- Optional second reviewer, `/codesage` questions in pull requests, a `.codesage.yml` per repository
- Measured on 64 test pull requests; CI fails when reviews get worse

## Stack

- **Web:** Next.js 15 (App Router), React 19, TypeScript
- **Auth:** Better Auth (email/password, GitHub, organizations)
- **Database:** PostgreSQL 17 + pgvector, Prisma
- **Jobs:** BullMQ on Redis, separate worker process
- **AI:** Vercel AI SDK — Gemini by default, Claude and OpenAI as fallbacks; Zod-validated output
- **Email:** Resend · **Logs:** Pino · **Tests:** Vitest · **CI:** GitHub Actions
- **Monorepo:** pnpm workspaces · **Local services:** Docker Compose

```text
apps/
  web/        Next.js app: pages, API routes, auth, webhooks
  worker/     Background jobs (reviews, PR reviews, scanners, code index, answers, cleanup)
packages/
  db/         Prisma schema + migrations
  ai/         Review schema, prompts, provider fallback, cache
  queue/      BullMQ queues
  notify/     Notifications + email
  github/     GitHub App client + webhook verification
  logger/     Pino logger
docs/         Architecture and decision records
```

## Getting started

Requires Node.js 20+, pnpm 11 and Docker.

```bash
pnpm install
pnpm db:up                                       # Postgres (:5433) + Redis (:6379)
cp apps/web/.env.example apps/web/.env.local     # fill in the values (comments explain each one)
echo "DATABASE_URL=postgresql://codesage:codesage@localhost:5433/codesage" > packages/db/.env
pnpm db:migrate
pnpm dev                                         # web on http://localhost:3000 + worker
```

At minimum set `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `GEMINI_API_KEY` and `REDIS_URL`. GitHub login, the GitHub App and email are optional and switch on when their variables are set.

Other scripts: `pnpm build`, `pnpm test`, `pnpm typecheck`, `pnpm eval` (review quality on test pull requests), `pnpm eval:check` (the same from stored answers, without AI requests), `pnpm db:studio`.

## Security notes

- Passwords hashed by Better Auth (scrypt); HttpOnly session cookies.
- All input validated with Zod; submitted code is treated as untrusted data in prompts (prompt-injection aware).
- Workspace data isolated by membership checks on every request.
- GitHub: short-lived installation tokens, signed webhooks, user OAuth tokens never stored.
- Rate limits in Redis; logs redact code and tokens.

## Troubleshooting

- **Port 5432 in use:** Docker Postgres is mapped to 5433 for that reason.
- **Rollup "blocked by Application Control policy" (Windows):** the workspace uses Rollup's WebAssembly build.
- **Gemini 503 "high demand":** temporary; add another provider key for automatic fallback.

## For AI agents

Read [AGENTS.md](AGENTS.md).
