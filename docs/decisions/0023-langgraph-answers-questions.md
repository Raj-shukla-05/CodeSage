# 0023: Questions about a repository are answered in a small LangGraph loop

**Status:** accepted (2026-12-29)

**Decision:**
- `apps/worker/src/search/answer.ts` is a LangGraph graph: search → ask the AI → it answers, or says which code it needs → look for that (at most twice) → check the sources (one more try if none is real). At most 4 AI requests a question, usually 1 or 2.
- The AI must first describe the code it needs. That description is always used as a search, also when it says "not found".
- It has no tools besides naming what to look for: searches, exact names and files in the index of this one repository.
- Every source is checked against the pieces it was shown. An answer without a real source is not shown to anyone.
- LangGraph calls our own `generateWithFallback`, no LangChain models. Tracing to LangSmith is switched off in the code, whatever the environment says.

**Why:**
- The question and the code often use different words. In the practice questions the AI's own description ("validates return URLs to prevent open redirects") found what the question ("send people to another website") did not.
- Measured once on 15 questions that were not used for tuning, Gemini 3.5 Flash-Lite: 14 right (judged by reading the answers next to the code), all links real, all 3 questions without an answer got "not found".

**Consequences:**
- "Not found" can be wrong: it missed the setting for iframes. The page has to say "I couldn't find it", not "it doesn't exist".
- The check proves that a source exists, not that the sentence follows from it. One practice question got a vague answer from weak sources.
- When the README already answers a question, the link goes to the README and not to the code.
- Two new packages in the worker (`@langchain/langgraph`, `@langchain/core`), JavaScript only.
- The caller has to make sure that the repository is still public before it asks.
