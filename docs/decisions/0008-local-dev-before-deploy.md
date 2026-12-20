# 0008 — Build PR reviews locally with a tunnel; deploy later

**Status:** accepted (2026-12-05)

**Decision:** Don't deploy until the product is worth showing. GitHub webhooks reach the laptop through a free Cloudflare quick tunnel; a development GitHub App (`codesage-dev-local`) is used. A separate production GitHub App and OAuth App come with deployment.

**Consequences:** No hosting cost now. The tunnel URL changes on restart, so the app's webhook URL has to be repointed each session.
