# 0010 — Local AI and OpenRouter in a model router

**Status:** accepted (2026-12-20)

**Decision:** Add Ollama (local, e.g. `qwen2.5-coder:7b`; `nomic-embed-text` for embeddings) and OpenRouter (e.g. free Nemotron 3 models for testing) as providers. A router picks a model per task; weak output (fails schema, lacks evidence, times out) falls through to the next provider. Dev testing prefers local; production defaults to Gemini.

**Consequences:** Lower API bills and an offline/private option. Local models are slow on this CPU-only laptop, so they are not used for user-facing reviews. Free OpenRouter endpoints may log prompts → never used for private customer code. Magnitude (SSD-offloaded big models) was considered and left for experiments.
