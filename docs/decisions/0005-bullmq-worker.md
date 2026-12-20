# 0005 — Reviews run as BullMQ jobs with live progress

**Status:** accepted (2026-12-04)

**Context:** AI reviews take 10–60 s; GitHub webhooks must be answered within 10 s.

**Decision:** `POST /api/review` saves a queued row and enqueues a BullMQ job (Redis). The worker runs it and publishes progress over Redis pub/sub; the browser listens over SSE with a DB-poll fallback. 3 attempts with backoff.

**Consequences:** Fast responses, retries, horizontal scaling. Redis down → 503 and the review is marked failed.
