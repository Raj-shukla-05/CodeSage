# 0001 — PostgreSQL + Prisma + pgvector

**Status:** accepted (2026-12-03)

**Context:** The original app used MongoDB. Workspaces, memberships, billing, PRs and findings are relational, and code search needs vectors.

**Decision:** PostgreSQL 17 with pgvector, Prisma ORM. Local in Docker on port 5433 (native Postgres holds 5432); hosted on Neon later. Old Mongo data not migrated.

**Consequences:** One database for relational data and embeddings, no extra vector service. Qdrant only if scale demands it.
