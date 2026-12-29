# Architecture

## Overview

```
 Browser ──▶ apps/web (Next.js: pages + API routes + Better Auth)
                │            │                    ▲
                │ enqueue    │ SQL                │ SSE (progress, notifications)
                ▼            ▼                    │
              Redis ◀──── PostgreSQL + pgvector   │
   (BullMQ queues, pub/sub,  (users, workspaces,  │
    rate-limit counters)      reviews, GitHub)    │
                │                                 │
                ▼                                 │
         apps/worker (BullMQ) ── publishes events ┘
                │
                ├──▶ AI providers (Gemini → Claude → OpenAI fallback)
                ├──▶ Resend (email)
                └──▶ GitHub API (installation tokens)

 GitHub ──webhook──▶ /api/github/webhook ──▶ queue "pr-reviews" ──▶ worker
```

A modular monolith (one Next.js app) plus one background worker. Slow AI work never runs inside a web request.

## Packages

| Package | Role |
| --- | --- |
| `apps/web` | UI, REST API, auth, SSE endpoints, webhook receiver |
| `apps/worker` | Runs review jobs, pull request reviews and answers, cleanup tasks |
| `packages/db` | Prisma schema, migrations, client |
| `packages/ai` | Review schema, prompts, preferences, provider fallback, cache |
| `packages/queue` | BullMQ queue definitions (`reviews`, `pr-reviews`, `pr-comments`, `code-index`, `repo-questions`) |
| `packages/notify` | Notification inbox, live push, email rules |
| `packages/github` | GitHub App JWT, installation tokens, API calls, webhook verification |
| `packages/logger` | Pino logger with redaction |

## Paste review flow

```
Client            Web API                 Redis/Queue        Worker              AI
  │ POST /review    │                          │                │                 │
  │────────────────▶│ save row "queued"        │                │                 │
  │                 │ enqueue (5 s timeout) ──▶│                │                 │
  │ 202 {id}        │                          │ job ──────────▶│ status running  │
  │◀────────────────│                          │                │ review ────────▶│
  │ GET …/events    │ subscribe review-events  │                │◀────────────────│
  │────────────────▶│◀──────── progress ───────│◀── publish ────│ save, done      │
  │ SSE done        │                          │                │ notify()        │
  │◀────────────────│                          │                │                 │
```
3 attempts with backoff; if the stream drops, the endpoint polls the DB every 3 s.

## GitHub App flow

```
Owner/admin ─▶ /api/github/install ─▶ GitHub install page ─▶ /api/github/callback
   (signed state + cookie checked, user token used once to list installations, never stored)
   → installation linked to the workspace → repos synced → /app/repositories

GitHub ─▶ /api/github/webhook
   signature check → dedupe by delivery id → plan:
     installation deleted / suspended / repos changed → update DB
     pull_request opened|reopened|synchronize|ready_for_review → queue "pr-reviews"
     pull_request closed → queue "pr-comments" (read 👍/👎)
     issue_comment | pull_request_review_comment with "/codesage …" → queue "pr-comments" (answer)
```

## Pull request review

```
changed files ─▶ hide secrets ─▶ look up new packages (OSV.dev, public repos only)
                     │                     │
                     ▼                     │
  repo at that commit ─▶ related code      │   (public repos only, in memory, ADR 0021)
                     │                     │
                     ▼                     │
                AI review ─▶ quality gate ─┴─▶ secrets, packages, AI findings ─▶ preview or GitHub
```
Everything after the first step only sees `[secret hidden]` (ADR 0019).

## Questions about a repository

```
"Build index" → queue "code-index" → worker: public? → archive → pieces (secrets hidden) → Postgres
                                                         → embeddings (Ollama, local) → Postgres
question → repo_question row → queue "repo-questions" → worker: still public?
  → search (words + meaning) → AI: answer, or look for more (max 2) → check sources → row → page
```

Public repositories only (ADR 0022, 0023). Search by words works before the embeddings are done.

## Multi-tenancy

Every user gets a personal workspace; teams are extra workspaces (Better Auth organizations) with owner/admin/member roles. Every query is scoped by `organizationId`, checked against membership in the database.

## Planned (plan v2)

PR review pipeline with a quality gate (evidence check, diff-line check, comment cap) and an optional second reviewer whose extra findings the main model judges (ADR 0018), linters with about ten rules (ADR 0020), model router (local Ollama, OpenRouter, Gemini, Claude), RAG over Tree-sitter chunks, a LangGraph review agent, and an eval suite. See `docs/decisions/0009-plan-v2-quality-first.md`.
