# 0018: A second reviewer, for public repositories that switch it on

**Status:** accepted (2026-12-28)

**Decision:**
- Where an owner or admin switches it on, a second model (Groq gpt-oss-120b) reviews the pull request too. The main model then judges what only the second one found. Everything passes the same quality gate.
- Off by default. Public repositories in preview mode only. The worker checks this for every review and asks GitHub whether the repository is still public, because our own record can be out of date.
- If anything goes wrong with it, the normal review goes ahead. The review notes say whether it ran, and why not.
- When a backup model did the main review, the second reviewer is skipped: the checker was only tested with the main model.
- The evals run this same code (`pnpm eval --second`).

**Why:** On the 37 test pull requests it caught 31 of 34 bugs instead of 25, with 7 unexpected comments instead of 4, at $0.0030 instead of $0.0012 per review. It missed the bar set beforehand (at most 3 unexpected comments on the 31 known pull requests) by one, so a person looks before anything is posted.

**Consequences:**
- Private repositories need a paid second model and a new decision; the switch alone can't allow them.
- Groq's free plan (100 requests a day, 8K tokens a minute) skips large pull requests.
- Reviews take a few seconds longer: the models run one after another.
- The checker was tuned on these test pull requests. Write new ones before changing its prompt again.
