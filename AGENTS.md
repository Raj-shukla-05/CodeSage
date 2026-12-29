# AGENTS.md

Instructions for AI coding agents (Claude Code, Cursor, Codex, …) working in this repo. Humans: see [README.md](README.md).

## Project

**CodeSage** is an AI code reviewer being grown into a SaaS: a GitHub App that reviews pull requests (inline comments, one-click fixes, summary, Check Run), codebase-aware reviews (RAG), teams and billing. Today: paste code → queued AI review with live progress → saved per workspace; team workspaces with roles and invites; settings; notifications; GitHub App connect + webhooks.

## Working rules

- **Commit after every finished task. Never push** until the user explicitly says "push".
- Commit messages: plain, describe what changed. **No AI attribution, no Co-Authored-By lines.**
- **Plan before acting:** before any code change, give a short plain-language plan (what and why, a few bullets). For a new feature or anything risky, **wait for the user's OK** before editing files. Small fixes inside an agreed task can go ahead.
- Short answers, bullets and diagrams over paragraphs. Challenge the user's assumptions when they look wrong; prefer the simplest MVP that works.
- Before overwriting or deleting anything, look at it first. Don't stop processes you didn't start.
- Never commit secrets: `.env*`, `secrets/`, `*.pem` are ignored; keep it that way.
- After each task, do the **end-of-task routine** below without being asked.

### End-of-task routine

1. Tests, typecheck and the review check pass (`pnpm test`, `pnpm typecheck`, `pnpm eval:check`); run the app for real when the change is user-facing.
2. Add an entry to `docs/internal/worklog.md` (what, commits, how verified, gotchas).
3. Rewrite the "Current state / Where we stopped / Next up" sections of `CLAUDE.local.md`.
4. Tick the box in `docs/internal/plan.md`.
5. New lasting decision → new file in `docs/decisions/`. User-visible change → `CHANGELOG.md`.
6. Commit.

## Where things live

| File | Purpose | In git? |
| --- | --- | --- |
| `README.md` | What CodeSage is, how to run it (humans) | yes |
| `AGENTS.md` | This file: rules, stack, commands, conventions | yes |
| `CLAUDE.md` | Claude-specific additions; loads this file | yes |
| `CLAUDE.local.md` | **Session memory**: current state, where we stopped, next up, local-only setup notes | no |
| `CHANGELOG.md` | User-visible changes | yes |
| `docs/architecture.md` | How the system fits together (diagrams) | yes |
| `docs/decisions/` | One short file per lasting decision (ADRs) | yes |
| `docs/internal/plan.md` | Roadmap (plan v2, phases A–H) | no |
| `docs/internal/plan-v1.md` | Original plan (kept for history) | no |
| `docs/internal/worklog.md` | Detailed log of every session | no |
| `docs/internal/research/` | Competitor and benchmark studies | no |
| `friends repo/RepoSentinel` | Friend's project, cloned for reference; code reuse approved | no (`.git/info/exclude`) |

## Tech stack

- **Monorepo:** pnpm 11 workspaces — `apps/web`, `apps/worker`, `packages/db`, `packages/ai`, `packages/queue`, `packages/logger`, `packages/notify`, `packages/github`.
- **Web (`apps/web`):** Next.js 15.5 App Router, React **19.1.1 (pinned — 19.3 broke Next 15's layout router)**. All TypeScript (allowJs off). Shared types in `src/types.ts`. lucide-react, plain CSS. API client is a typed `fetch` wrapper (`src/api/reviewApi.ts`).
- **Auth:** Better Auth 1.7 — email/password + GitHub OAuth (account linking), email verification + password reset via Resend, organization plugin (workspaces), changeEmail + deleteUser. Prisma adapter, `nextCookies` plugin (must stay last). Route `src/app/api/auth/[...all]/route.ts`; server `src/lib/auth.ts`; client `src/lib/auth-client.ts` wrapped by `src/context/AuthContext.tsx`. Review state: `src/context/ReviewContext.tsx`. Auth inputs: `components/auth/TextField.tsx` (flex layout so icons never overlap text).
- **Env validation:** `src/lib/env.ts` (Zod), run at start from `src/instrumentation.ts`.
- **DB (`packages/db`):** PostgreSQL 17 + pgvector (Docker), Prisma 6.19. Models: Better Auth tables (user, session, account, verification, organization, member, invitation) + review, review_settings, notification, notification_settings, github_installation, github_repository, github_webhook_delivery, review_comment_feedback (👍/👎 per posted comment), repo_question (questions on /app/ask), ai_call (one row per AI request, failed ones included; `costUsd` null = unknown).
- **AI (`packages/ai`):** Vercel AI SDK 4.3 (`generateObject` + Zod). Providers: Gemini (default `gemini-3.5-flash-lite`, optional second model `GEMINI_FALLBACK_MODEL`), Anthropic (`claude-sonnet-5-5`), OpenAI (`gpt-4.1-mini`), Groq (`openai/gpt-oss-120b`; counts as free, so no private code, until `GROQ_PLAN=paid`), OpenRouter (`OPENROUTER_MODEL` = comma-separated list tried in order; default `openrouter/free` = a random free model, backup only), Ollama (local, `OLLAMA_MODEL`). Order per task: `AI_ORDER_PR` / `AI_ORDER`, else `AI_PROVIDER` then the cloud providers; Ollama only when listed. Free models never receive private code: the worker asks GitHub whether a "public" repository still is (`pr/visibility.ts`), no answer counts as private. Shared fallback loop in `generate.ts` (reports every call through `onCall`; the worker saves them to `ai_call`); prices by hand in `pricing.ts`; poor answers (`quality.ts`, `checkFindings` in the worker's `gate.ts`) get one try on `AI_ESCALATION_MODEL` = `provider:model`, off when unset; PR review schema/prompt in `prReview.ts`. Second reviewer: `secondReview.ts` (checker prompt, comparing, verdicts), model from `AI_SECOND_REVIEWER` = `provider:model` (default Groq, `none` = off). No fake review — 502 if all fail. Review preferences in `preferences.ts`. In-process LRU cache (key includes preferences).
- **Worker (`apps/worker`):** BullMQ worker run with tsx. Reads `apps/web/.env.local` in dev. `processReview.ts` = job logic (dependency-injected, tested); `index.ts` wires Prisma/AI/Redis, re-queues orphaned reviews on start, graceful shutdown. `WORKER_CONCURRENCY` (5). `pr/processPullRequest.ts` = PR review job (fetch files → `pr/files.ts` selection → AI → `pr/gate.ts` quality gate (fixes that may overlap nearby lines are shown as plain code, `manualFix`) → one GitHub review with suggestion blocks + `CodeSage` check run → review row `source=github_pr`). `github_repository.reviewMode`: `preview` (default) saves the exact review in `review.githubDraft` and writes nothing to GitHub; `auto` posts. Publishing: `apps/web/src/lib/publishReview.ts` (claim via `publishState`, hidden review marker, so it never posts twice). `github_repository.secondReviewer` → `pr/secondReviewer.ts`: public repos in preview mode only, visibility is asked from GitHub every time, never throws, says in the notes whether it ran (ADR 0018). `.codesage.yml` = `pr/repoConfig.ts`: default branch only, can only tighten (ADR 0015). Repeated reviews = `pr/incremental.ts`: compared with the last review **posted** on GitHub; the AI sees the whole PR, the gate drops non-serious findings outside new lines; force-push → full review.
- **Scanners (ADR 0019):** `packages/github/src/secrets.ts` finds and hides secrets; anything new that reads code or text from GitHub must go through `cleanPatch` / `hideSecrets` first. `pr/scan.ts` turns them into findings and drops AI repeats, `pr/packages.ts` reads lock files, `pr/osv.ts` asks OSV.dev (public repos only). Scanner comments carry `SCAN_MARK` and are matched by fingerprint only. Pasted code: `apps/web/src/lib/pastedCode.ts` hides secrets before the review row is saved and stores them as its first issues; the worker's `mergeIssues` adds the AI's. In tests, build fake keys from pieces: GitHub blocks pushes with real-looking ones.
- **Linters (ADR 0020):** `pr/lint.ts` reads the whole changed files and runs `pr/linters.ts` (Ruff as WebAssembly, ESLint) in a thread (`pr/lintThread.ts`) while the AI works; only added lines are reported. Rules, texts and what counts as an AI repeat: `pr/lintRules.ts`. Few rules, real bugs only: try a new one on real code first. Never load the repository's own linter config.
- **Related code (ADR 0021):** `apps/worker/src/code/` = `parser.ts` (Tree-sitter as WebAssembly, JS/TS + Python), `resolve.ts` (imports → files), `related.ts` (callers and definitions in unchanged files, max 12,000 characters), `archive.ts` (reads GitHub's .tar.gz in memory). `pr/related.ts` runs it in a thread (`pr/thread.ts`, shared with the linters), public repos only, stores nothing. The prompt gets a block for it only when there is something to show: keep it that way, or every eval answer has to be asked again. `pnpm eval --no-context` measures without it; the `repo-*` and `holdout3-*` test PRs need it.
- **Exact search (ADR 0024):** `code/mentions.ts` finds where the rest of the repository still writes a name that the pull request takes away, settings and SQL files included. Its places carry `mention` and get their own instruction (`MENTIONS` in `prReview.ts`), only sent when there are any.
- **Code index and questions (ADR 0022, 0023):** `apps/worker/src/search/` = `pieces.ts` (one piece per function or Markdown section, secrets hidden first), `embed.ts` (`nomic-embed-text` in Ollama, local only), `store.ts` (the SQL for them; `apps/web/src/lib/askServer.ts` only counts pieces; tables `code_index`, `code_chunk`), `search.ts` (words + meaning merged), `buildIndex.ts` (job, queue `code-index`, public repositories only). `answer.ts` = LangGraph loop that answers a question (max 4 AI requests, prompt in `packages/ai/src/repoChat.ts`), `citations.ts` = drops sources the AI was not shown (ADR 0023). Page `/app/ask`: `POST /api/ask` saves a `repo_question` (secrets hidden first) → queue `repo-questions` → `answerJob.ts`, which asks GitHub before every answer whether the repository is still public (if not: index deleted, no answer). Anything else that calls `answer.ts` must do the same. The page asks for progress every 1.5 s and makes links only from checked sources (`apps/web/src/lib/askCode.ts`), never from what the AI wrote. `pnpm eval:search` measures it on `evals/search/questions.json` in a database of its own (`codesage_eval`); never tune to the `holdout` questions.
- **PR comments:** queue `pr-comments` (`packages/queue/src/comments.ts`). `/codesage <question>` → `pr/answerQuestion.ts` + `packages/ai/src/prChat.ts`; only if `github_repository.repliesEnabled`, only for people with write access, answer cleaned by `cleanAnswer` (`packages/github/src/chat.ts`), ADR 0016. Reactions: GitHub sends no event, so `pr/collectFeedback.ts` reads them after a review and when a PR closes.
- **Review flow:** `POST /api/review` → row `queued` → enqueue (job id = review id, 5 s timeout → 503) → worker sets running/done/failed and publishes `review-events:<id>` → `GET /api/reviews/[id]/events` (SSE + 3 s DB poll fallback) → client fetches the review. 3 attempts, backoff 5 s/10 s; "no provider configured" is unrecoverable. History lists `done` only.
- **Notifications (`packages/notify`):** `notify()` saves a row, publishes on Redis `notifications:<userId>`, emails if `notification_settings` allow (`rules.ts`). Sources: worker (review_done / review_critical / review_failed) and auth org hooks (`apps/web/src/lib/notifications.ts`: invited, member_joined, role_changed). Read notifications older than 90 days pruned by the worker.
- **Rate limits:** `src/lib/rateLimitCore.ts` (limits; counting shared with the worker in `packages/queue/src/limits.ts`) + `src/lib/rateLimit.ts` (Redis Lua, keys `rl:*`, in-memory fallback, 429 + Retry-After). Table below.
- **GitHub App (`packages/github`, only dep undici):** requests retry on network failures (`http.ts`: 3 s connect timeout, 4 tries, writes only if never sent); repeated comments are matched by place + category (`reported.ts`); app JWT (RS256), cached installation tokens, code exchange, user installations, repos, uninstall, webhook signature check + pure `planWebhook`. Web: `lib/github.ts`, `lib/githubState.ts` (HMAC-signed state + httpOnly cookie `cs_gh_state`), `lib/githubWebhook.ts` (dedupe via `github_webhook_delivery`, install/suspend/repo sync, PR events → queue `pr-reviews`, comments and closed PRs → `pr-comments`, job id `pr-<repo>-<n>-<sha>`). Routes under `/api/github/*`. Page `/app/repositories`.
- **Logging:** Pino via `@codesage/logger` (pretty in worker dev, JSON otherwise, redacts code/tokens). Web uses `src/lib/logger.ts`.
- **Tests:** Vitest in ai, github, queue, notify, worker, web (523 tests). **CI:** `.github/workflows/ci.yml` — install, prisma generate, typecheck, test, eval:check, build.
- **Evals (`apps/worker/evals`, ADR 0017):** each folder in `cases/` is a test PR (`case.json` = expected findings, `before/`, `after/`, `reviewed/` for repeated reviews, optional `strictness`). `runCase.ts` runs the real PR job with fakes, `model.ts` paces, caps and saves Gemini calls, `score.ts` scores. `--second` adds the second reviewer, through the same code as production. Scores to beat and the AI answers behind them: `baseline/`. `pnpm eval:check` (also in CI) repeats them without AI requests and fails when reviews got worse or a prompt, schema or default model changed: then run `pnpm eval --save-baseline`, and the same with `--second groq:openai/gpt-oss-120b` (stops at 40 requests, run again to continue). `evals/lookup/` (`--set lookup`, own baseline `lookup.json`, also in `eval:check`) = 17 pull requests whose proof sits where imports don't lead. Prompt changes: tune with `--tune`, which leaves the `holdout-*` PRs out; run those once at the end and never adjust the prompt to them.
- **Local services:** `docker-compose.yml` → Postgres **localhost:5433** (user/pass/db `codesage`), Redis 6379.

## Commands

```bash
pnpm db:up          # docker compose up -d (Postgres + Redis)
pnpm db:migrate     # prisma migrate dev (packages/db)
pnpm dev            # web (:3000) + worker; pnpm dev:web / pnpm dev:worker separately
pnpm build | pnpm test | pnpm typecheck
pnpm eval           # review quality on test PRs, real Gemini calls (--only <id>, --tune, --model <gemini model or groq:model>, --second <model>, --fresh, --no-context, --save-baseline)
pnpm eval:search    # does the repository search find the right file (--holdout, --only <repo>, --show, --export/--import <file> for Colab); needs Postgres and Ollama, no AI requests
pnpm eval:answers   # answers about the test repositories, real Gemini calls (--final, --only <id>, --max <n>); read them yourself, needs eval:search to have run once and Ollama
pnpm eval:check     # same scores from stored answers: no AI requests, fails when reviews got worse
```

Env: `apps/web/.env.local` (template `apps/web/.env.example`; the worker reads the same file) and `packages/db/.env` (DATABASE_URL for the Prisma CLI).

## Routes

| Route | File |
| --- | --- |
| `/` | app/page.tsx → views/Landing (components/landing/*) |
| `/login`, `/register`, `/forgot-password`, `/reset-password` | views/* + layouts/AuthLayout |
| `/app` | views/Overview.tsx (real stats via `/api/stats`, `/api/activity`) |
| `/app/review` | views/Dashboard — review editor + history |
| `/app/repositories` | views/Repositories.tsx — GitHub installations + repos |
| `/app/ask` | views/AskCode.tsx — questions about a public repository |
| `/app/members` | views/Members.tsx |
| `/app/settings?tab=profile\|workspace\|review\|notifications` | views/Settings.tsx + components/settings/* |
| `/accept-invitation/[id]` | views/AcceptInvitation.tsx |
| `/review/[id]` | views/ReviewDetail (PR reviews render components/review/PullRequestReview; pure helpers in lib/prReview.ts) |
| API | `POST /api/review` (202), `GET /api/reviews`, `GET/DELETE /api/reviews/[id]`, `POST /api/reviews/[id]/publish`, `GET /api/reviews/[id]/events` (SSE), `GET /api/stats`, `GET /api/activity`, `GET/PUT /api/settings/review`, `GET/PUT /api/settings/notifications`, `GET /api/notifications`, `POST /api/notifications/read`, `GET /api/notifications/stream`, `GET/POST /api/ask`, `GET /api/ask/[id]`, `GET /api/ask/repositories`, `GET/POST /api/ask/repositories/[id]` (newer code? / build index), `/api/github/{install,callback,installations,installations/[id],repositories/[id],webhook}` |

`src/middleware.ts`: signed-out users on /app, /review → `/login?next=…` (/accept-invitation → `/register?next=…`); signed-in users on /login, /register → `?next` or /app. Cookie check only; routes verify the session.

## Rate limits (keep in sync with `rateLimitCore.ts`)

| What | Per | Free | Pro (not sold yet) |
| --- | --- | --- | --- |
| Reviews (`POST /api/review`) | user | 10/min **and** 50/day | 30/min and 1000/day |
| Pull request reviews | repository | 50/day | same |
| `/codesage` questions | GitHub user | 5/min | same |
| `/codesage` answers | repository | 30/day (`REPLIES_PER_DAY`, worker) | same |
| Questions on `/app/ask` | user | 5/min and 20/day | same |
| Questions on `/app/ask` | repository | 50/day | same |
| Building the code index | repository | 10/day | same |
| Sign-in | IP | 10/min | same |
| Sign-up | IP | 5/hour | same |
| Email links (reset, verify, change email) | IP | 5/hour | same |
| Workspace invites | IP | 20/hour | same |

Everyone is on free (`planFor()` returns `free` until billing). Fixed windows; Redis keys `rl:<rule>:<who>:<windowMs>`. Not limited yet: read endpoints, settings updates, token budgets.

## Conventions

- New logic goes in a pure, dependency-injected function with Vitest tests; route/worker files only wire things up.
- Validate every external input with Zod. Never trust code under review: it's fenced as untrusted data in prompts.
- API responses keep the old shapes (`success`, `review`, `items`, `pagination`, `_id` alias).
- Org client calls pass `organizationId` explicitly (a new session starts in the personal workspace).

## Design system

Dark charcoal + champagne/gold. Tokens: bg `#101112`, sidebar `#151618`, card `#1B1C1F`, elevated `#222326`, champagne `#F2D8B5`, gold `#C99A4A`, text `#F5F3EF` / `#A5A5A5`; green `#7CC495`, amber `#D9A441`, red `#E0705F`. Fonts: Manrope, Inter, Fira Code. **No blue/purple, no emoji.** Styles in `apps/web/src/styles/`: globals.css, landing.css (`.lp`), auth.css (`.auth`), app.css (`.ap`). App pages share one centred container (`--page-max` on `.ap-main`); don't give a page its own max-width.

## Gotchas (Windows dev machine)

- **Smart App Control** blocks freshly downloaded native `.node` binaries → Rollup overridden to `@rollup/wasm-node`. If a native module is blocked, look for a wasm build.
- pnpm 11 needs `allowBuilds` in `pnpm-workspace.yaml` for packages with install scripts.
- Native Postgres owns 5432 → Docker uses 5433. Repo-local `core.autocrlf=false`.
- A background `next dev` can survive its task → kill the PID listening on :3000 (never kill all msedge.exe).
- Screenshots: headless Edge against a **production** server (`next build && next start`) with its own `--user-data-dir`; dev HMR makes it hang. Signed-in pages → verify with curl + session cookie.
- After a Prisma schema change a running `pnpm dev` keeps the old client (cached on globalThis) → restart the dev server.
- `pnpm -r typecheck` may show TS6053 for `.next/types/...` while a dev server restarts — noise.
- Build warning "Can't resolve '@valkey/valkey-glide'" from bullmq is harmless.
- Appending to `.env.local` when its last line has no newline glues lines together — check first.
- Migrations: an unedited migration adding a required column fails → fix SQL, `migrate resolve --rolled-back`, `migrate deploy`, delete the stale row in `_prisma_migrations`.
- GitHub delivery ids exceed JS number precision → parse as text.
