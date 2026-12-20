# 0009 — Plan v2: quality-first reviews

**Status:** accepted (2026-12-20)

**Context:** Benchmarked against CodeRabbit (market leader; main complaint: noisy, sometimes wrong comments) and RepoSentinel (strong grounding, scanners, RAG; no SaaS features).

**Decision:** Every PR comment must pass a quality gate from the first release: verbatim evidence from the real code, line inside the diff, dedupe, comment cap, and fixes that apply cleanly; later a judge model. Repos can choose dry-run preview or auto-post. Evals move earlier so quality is measured before billing. Phase order A–H: PR review → local AI router → config/chat → evals → scanners → whole-repo brain (LangGraph, RAG) → billing/reach → launch.

**Consequences:** Fewer but trustworthy comments, measurable quality. Billing comes later than in plan v1.
