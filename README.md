# CodeSage

AI code reviews. Paste a snippet, pick a language, and get back a list of issues (bugs, security, performance, style) with severity and line numbers, a refactored version of the code, and suggestions. Reviews are saved to your account.

Being built into a full SaaS: GitHub App pull-request reviews, codebase-aware reviews (RAG), teams and billing.

## Stack

- **Web:** Next.js 15 (App Router), React 19, TypeScript
- **Auth:** Better Auth (email + password; sessions in Postgres)
- **Database:** PostgreSQL 17 with pgvector, Prisma ORM
- **AI:** Vercel AI SDK with Google Gemini (default), Anthropic Claude and OpenAI as fallbacks; Zod-validated structured output
- **Monorepo:** pnpm workspaces
- **Local services:** Docker Compose (Postgres, Redis)
- **Tests:** Vitest
- **CI:** GitHub Actions — typecheck, tests and production build on every push and pull request

```text
apps/
  web/              Next.js app: pages, API routes, auth
packages/
  db/               Prisma schema, migrations, client
  ai/               Review schema, prompt, provider fallback, cache, sanitizer
docker-compose.yml  Postgres (pgvector) on :5433, Redis on :6379
```

## Getting started

Requires Node.js 20+, pnpm 10+ and Docker.

```bash
pnpm install
pnpm db:up                         # start Postgres + Redis
cp apps/web/.env.example apps/web/.env.local   # then fill in the values
echo "DATABASE_URL=postgresql://codesage:codesage@localhost:5433/codesage" > packages/db/.env
pnpm db:migrate                    # create tables
pnpm dev                           # http://localhost:3000
```

Environment (`apps/web/.env.local`):

| Variable | Notes |
| --- | --- |
| `DATABASE_URL` | Postgres connection string |
| `BETTER_AUTH_SECRET` | Random 32+ byte string (`openssl rand -base64 32`) |
| `BETTER_AUTH_URL` | `http://localhost:3000` locally |
| `AI_PROVIDER` | `gemini` (default), `anthropic` or `openai` — tried first |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Default `gemini-2.5-flash` |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | Optional fallback |
| `OPENAI_API_KEY`, `OPENAI_MODEL` | Optional fallback |

Providers without an API key are skipped. If a call fails (for example a 503 overload), the next configured provider is tried.

Other scripts: `pnpm build`, `pnpm test`, `pnpm typecheck`, `pnpm db:studio`.

## Routes

| Path | |
| --- | --- |
| `/` | Landing page |
| `/login`, `/register` | Sign in / sign up |
| `/app` | Dashboard overview (stats, repositories and activity are placeholders for now) |
| `/app/review` | Code review editor and history |
| `/review/:id` | A saved review |
| `/api/auth/*` | Better Auth |
| `POST /api/review` | Run a review |
| `GET /api/reviews`, `GET/DELETE /api/reviews/:id` | Review history |

## Security notes

- Passwords hashed by Better Auth (scrypt); session cookie is HttpOnly.
- Review endpoint is rate-limited per user and validates input with Zod (max 50,000 characters, control characters stripped).
- The prompt treats submitted code as untrusted data and flags prompt-injection attempts.
- Identical submissions are served from an in-memory cache instead of calling the model again.

## Troubleshooting

- **Port 5432 already in use:** the Docker Postgres is mapped to 5433 for that reason.
- **Rollup "blocked by Application Control policy" on Windows:** the workspace overrides Rollup with its WebAssembly build.
- **Gemini 503 "high demand":** temporary; set another provider key to get automatic fallback.
