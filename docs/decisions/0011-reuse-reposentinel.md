# 0011 — Reuse RepoSentinel code where it fits

**Status:** accepted (2026-12-20)

**Decision:** The author of RepoSentinel (a friend; the user also contributed) approved reusing its code. Candidates: evidence grounding, dry-run publish, Tree-sitter symbol extraction, dependency graph, hybrid retrieval, LangGraph assistant, scanners, token encryption.

**Consequences:** Faster Phases A, E and F. Code is adapted, not copied blindly: CodeSage uses Next.js API routes, pgvector instead of Qdrant, and multi-tenant workspaces.
