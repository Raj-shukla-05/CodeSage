# 0014 — Own AI call log, and a rule-based quality switch

**Status:** accepted (2026-12-27); refines 0010

**Decision:**
- Every AI request, failed ones included, is a row in `ai_call` with tokens and cost. No Langfuse.
- Provider order per task stays fixed (`AI_ORDER`, `AI_ORDER_PR`). No automatic "best model" choice.
- An answer is poor when plain checks say so. Pull requests: no finding matches the code, or more than half of 3+ don't. Pasted code: empty or placeholder code, or issues on lines that don't exist. Zero findings is never poor.
- A poor answer gets one second try on `AI_ESCALATION_MODEL` (off when unset), and the better answer is kept.
- `openrouter/free` is a backup only. OpenRouter documents it as a random pick among free models that support the request, so it can't be the stronger model.
- Groq is the first backup after Gemini, for pull requests and pasted code. A provider on a free plan never gets private repositories (`GROQ_PLAN=paid` lifts that for Groq).

**Why:** Billing needs our own usage numbers anyway. There are no scores yet to say which model is best, and a judge model would double the cost of every review.

**Consequences:**
- Prices in `packages/ai/src/pricing.ts` are updated by hand; an unlisted model shows an unknown cost, not zero.
- A timeout may be billed without telling us the tokens, so totals can be slightly low.
- Revisit the order and the "poor" limits when the evals (Phase D) give scores.
