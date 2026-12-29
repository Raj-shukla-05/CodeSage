# Decisions (ADRs)

One short file per lasting decision: what we chose, why, and what it costs us. Add a new file instead of editing an old one; mark replaced ones "Superseded by NNNN".

| # | Decision | Date |
| --- | --- | --- |
| [0001](0001-postgres-prisma-pgvector.md) | PostgreSQL + Prisma + pgvector | 2026-12-03 |
| [0002](0002-nextjs-full-stack.md) | Next.js as the full-stack app, separate worker | 2026-12-03 |
| [0003](0003-better-auth.md) | Better Auth for auth and workspaces | 2026-12-03 |
| [0004](0004-multi-provider-ai.md) | Gemini default with provider fallback, no fake reviews | 2026-12-03 |
| [0005](0005-bullmq-worker.md) | Reviews run as BullMQ jobs with live progress | 2026-12-04 |
| [0006](0006-unverified-users-cannot-review.md) | Unverified users can sign in but not run reviews | 2026-12-04 |
| [0007](0007-personal-workspaces.md) | Every user has a personal workspace | 2026-12-04 |
| [0008](0008-local-dev-before-deploy.md) | Build PR reviews locally with a tunnel; deploy later | 2026-12-05 |
| [0009](0009-plan-v2-quality-first.md) | Plan v2: quality-first reviews | 2026-12-20 |
| [0010](0010-local-ai-and-openrouter.md) | Local AI and OpenRouter in a model router | 2026-12-20 |
| [0011](0011-reuse-reposentinel.md) | Reuse RepoSentinel code where it fits | 2026-12-20 |
| [0012](0012-opus-5-6-coding-agent.md) | Opus 5.6 as the coding agent | 2026-12-23 |
| [0013](0013-preview-first-reviews.md) | Pull request reviews are previewed first | 2026-12-25 |
| [0014](0014-ai-call-log-and-quality-switch.md) | Own AI call log and a rule-based quality switch | 2026-12-27 |
| [0015](0015-repo-config-file.md) | `.codesage.yml` can tighten a review, never loosen it | 2026-12-27 |
| [0016](0016-replies-to-questions.md) | `/codesage` answers questions, and does nothing else | 2026-12-27 |
| [0017](0017-evals.md) | Evals run the real review job on made-up pull requests | 2026-12-28 |
| [0018](0018-second-reviewer.md) | A second reviewer, for public repositories that switch it on | 2026-12-28 |
| [0019](0019-security-scanners.md) | Two scanners of our own: secrets and vulnerable packages | 2026-12-28 |
| [0020](0020-linters-with-few-rules.md) | Linters with a few rules of our own choice, no Semgrep | 2026-12-29 |
| [0021](0021-related-code-from-a-code-graph.md) | Reviews see related code from unchanged files, found by following imports | 2026-12-29 |
| [0022](0022-pgvector-for-the-code-index.md) | The code index goes into Postgres (pgvector), not Qdrant | 2026-12-29 |
| [0023](0023-langgraph-answers-questions.md) | Questions about a repository are answered in a small LangGraph loop | 2026-12-29 |
