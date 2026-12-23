# 0012 — Opus 5.6 as the coding agent

**Status:** accepted (2026-12-23)

**Decision:** Development switches from Claude Opus 5.5 to Opus 5.6 (`claude-opus-5-6`) in Claude Code. CodeSage's own review models are unchanged (Gemini, OpenRouter, OpenAI, local Ollama).

**Consequences:** No project-file changes needed beyond a stricter "short plan first, wait for OK on new features" rule, because 5.6 tends to act before explaining. If an Opus/Sonnet 5.6 model is ever added as a CodeSage provider, its API rejects forced tool use, sampling parameters, prefill and thinking budgets, so structured output must be tested first.
