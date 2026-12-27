# 0015 — `.codesage.yml` can tighten a review, never loosen it

**Status:** accepted (2026-12-27)

**Decision:** A repository may hold a `.codesage.yml` with `ignore`, `strictness`, `rules` and `auto_post`.
- It is always read from the **default branch**, never from the pull request.
- Strictness: the file wins. Rules: added to the workspace's. Ignored paths: added to the built-in skips, and listed in the review.
- Posting: preview wins if either side asks for it. `auto_post: true` has no effect.
- A file with a mistake is not used, the review waits for approval, and the summary says why. If GitHub can't be reached, the job retries.

**Why:** A pull request must not weaken or skip its own review. Anyone who can merge can edit the file, but only workspace owners and admins may switch posting on (ADR 0013). A broken file may have asked for preview, so guessing "post" would be the unsafe side.

**Consequences:**
- Changes count only after they reach the default branch, also for pull requests into other branches.
- Ignore patterns are matched by our own small matcher, not a RegExp, so a hostile pattern can't hang the worker. `!` patterns are not supported.
