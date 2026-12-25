# 0013 — Pull request reviews are previewed first

**Status:** accepted (2026-12-25)

**Decision:** Each connected repository has a review mode. `preview` (the default, also for repositories connected before this change) keeps a finished review in CodeSage until an owner or admin publishes it. `auto` posts it straight away. Only owners and admins can change the mode or publish.

**Why:** Reviews have only been tested on one real pull request, and a wrong public comment costs more than a delay. CodeRabbit posts automatically and its docs describe no approval step, so this also sets CodeSage apart.

**Consequences:**
- Preview mode writes nothing to GitHub, not even a check run.
- The exact review is saved with the preview, so publishing never runs the AI again.
- A review is published whole; picking or editing comments is not supported.
- Revisit at launch: make `auto` the default for newly connected repositories once the evals (Phase D) show few false alarms.
