# 0004 — Gemini default with provider fallback, no fake reviews

**Status:** accepted (2026-12-03); extended by 0010

**Decision:** Vercel AI SDK with Zod structured output. Gemini (`gemini-2.5-flash`) is the default, then `gemini-2.5-flash-lite`, then Claude and OpenAI if their keys are set. If all fail the API returns 502 — never a made-up review.

**Consequences:** Survives provider outages (Gemini 503s happen). Only providers with keys are tried.
