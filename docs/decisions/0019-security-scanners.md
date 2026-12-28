# 0019: Two scanners of our own: secrets and vulnerable packages

**Status:** accepted (2026-12-28); linters: ADR 0020

**Decision:**
- **Secrets:** our own rules (started from RepoSentinel's) run inside the worker and the webhook. Every secret in a pull request is replaced with `[secret hidden]` before the code, title or question reaches the AI, the database, the queue, a log or GitHub. If this step fails, the review fails and is retried.
- We never show or store a part of a secret or a hash of it. A hash of a weak password can be guessed.
- Known formats are critical. Values that only have a telling name are high, and are hidden but not reported in tests and docs.
- **Packages:** OSV.dev gets the names and versions of packages a pull request adds or changes. Public repositories only; GitHub is asked each time. If OSV fails, the review goes on and says so.
- Scanner comments come first and don't count towards the AI's comment limit. Code drops AI comments about the same thing; the prompt doesn't mention scanners.

**Why:**
- Plain TypeScript needs no Docker and no program file that Windows blocks. Gitleaks only gets security fixes now. Secretlint 13.1 with its default settings found 4 of 10 made-up keys, RepoSentinel's rules all 10.
- Hiding has to happen before anything else sees the text, so it must be a function, not a separate program.
- We found no statement on whether OSV keeps queries, and names like `@company/billing` can reveal something about a private project.
- An unchanged prompt keeps the eval scores valid.

**Consequences:**
- Only what the rules recognise is hidden. New key formats need a new rule in `packages/github/src/secrets.ts`.
- Pasted code (added 2026-12-29) follows the same rules, in the web app before the review is saved. The original is not kept, so the page shows `[secret hidden]` too. If hiding fails, the review doesn't start.
- A leaked key that is replaced with another one on the same line is not reported a second time.
- Lock files read so far: `package-lock.json`, `pnpm-lock.yaml`, pinned `requirements*.txt`. The review names the ones it can't read.
- Private repositories need a new decision, or a local copy of the OSV database.
