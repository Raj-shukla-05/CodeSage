# Changelog

User-visible changes. Format: [Keep a Changelog](https://keepachangelog.com/). Not released yet, so everything sits under "Unreleased", grouped by milestone.

## [Unreleased]

### Forgotten places (Phase F) — 2026-12-29
- When a pull request renames or removes an event, setting, status, database column or function, reviews of public repositories check whether another file still uses the old name, also in settings, SQL and Docker files. Comments name that file and what goes wrong there.

### Ask the code (Phase F) — 2026-12-29
- New page **Ask the code**: ask how a public repository works and get a short answer with links to the exact lines on GitHub. When CodeSage can't find it, it says so. JavaScript, TypeScript, Python and Markdown.
- An owner or admin builds the search index once and updates it when GitHub has newer code. Files ignored in `.codesage.yml` are left out, passwords and keys are hidden, and the index is deleted when the repository is disconnected or found to be private.
- Only you see your questions. Limits: 5 a minute and 20 a day per person, 50 a day per repository.

### Related code (Phase F) — 2026-12-29
- Pull request reviews of public repositories also read code outside the pull request: who uses the functions it changes, and what the functions it uses really do. This finds changes that break another file. JavaScript, TypeScript and Python. The review notes list the files that were read, or say why none were. The code is not stored.

### Linters (Phase E) — 2026-12-29
- Pull request reviews check changed Python, JavaScript and TypeScript files with a few linter rules: names that were never imported (Python), risky shell commands, `eval`, unsafe YAML loading, switched-off certificate checks and React hook mistakes. Only on lines the pull request adds, never about style.

### Passwords in pasted code (Phase E) — 2026-12-29
- Passwords and keys in pasted code are replaced with `[secret hidden]` before the code is saved or sent to an AI. The review lists those that look real with their line, and a note says how many were hidden.

### Security scanners (Phase E) — 2026-12-28
- Pull request reviews find passwords and keys in the changed lines and list them first. CodeSage replaces them with `[secret hidden]` before the code is saved or sent to an AI, and never shows any part of them. `/codesage` answers do the same.
- For public repositories, new and changed packages are checked for known security holes with OSV.dev, with the version that fixes them. Works with `package-lock.json`, `pnpm-lock.yaml` and pinned `requirements.txt` files. The review says when packages were not checked, and why.

### Private code (Phase D) — 2026-12-28
- Fixed: when a public repository became private, reviews and `/codesage` answers could still fall back to a free AI model until someone pressed Refresh. CodeSage now asks GitHub each time.

### Second reviewer (Phase D) — 2026-12-28
- Owners and admins can switch on **Second reviewer** for a public repository: another AI model reviews each pull request as well, and the main one checks what only that model found. Off by default, and only while reviews wait for someone to publish them. The review notes say whether it ran, and why not.

### Better pull request reviews (Phase D) — 2026-12-28
- The AI works through the changed code step by step before it lists problems, and severity follows a clear definition: high means wrong results or a crash in normal use, not only with unusual input.
- Fixed: real findings were dropped when the AI quoted the code with the "+" of the diff in front.

### Fewer repeated comments (Phase C) — 2026-12-27
- A problem already commented on is recognised when the AI selects a few lines more or fewer than last time.

### Missing imports (Phase C) — 2026-12-27
- Pull request reviews check newly added files for names that are used but never imported or defined. Files shown only in part are left out, because the import may just be out of view.

### Feedback on comments (Phase C) — 2026-12-27
- Overview shows how many of CodeSage's GitHub comments people found useful, from the thumbs up and down given by those who can push to the repository. Read when a pull request is reviewed again or closed.

### Answers to questions (Phase C) — 2026-12-27
- Write `/codesage` and a question in a pull request comment, and CodeSage answers there. Off until an owner or admin switches **Answers** on for the repository; only people who can push to it get an answer.

### Repeated reviews (Phase C) — 2026-12-27
- A new push gets a review focused on what changed since the last review posted on GitHub. The AI still sees the whole pull request, and serious problems in older code are still reported. After a force-push or rebase everything is reviewed again.
- Fixed: after two quick pushes, the review of the first commit could be about the files of the second.
- At most 50 pull request reviews per repository per day.

### Repository settings file (Phase C) — 2026-12-27
- A `.codesage.yml` on the default branch can set ignored paths, strictness and extra rules, and can hold reviews back for approval. It can't switch automatic posting on, and a pull request can't change the rules for its own review.
- Pull request reviews list what was skipped and why, in CodeSage as well as on GitHub.

### Model router and AI costs (Phase B) — 2026-12-27
- Reviews use `gemini-3.5-flash-lite`: Google retired the previous model. Each review records the model that really answered.
- Owners and admins see what each review used and cost, retries included, and the workspace's AI cost for the last 30 days on Overview. Costs we don't know are shown as unknown, never as free.
- When an AI answer fails basic checks (quotes code that isn't there, leaves code out), CodeSage can ask a stronger model once and keep the better answer. Off until `AI_ESCALATION_MODEL` is set.
- `OPENROUTER_MODEL` accepts a list of models, tried in order, so a busy free model no longer ends the backup chain.
- Groq is a new AI provider. It can back up pull request and pasted-code reviews; private repositories stay off its free plan.
- Fixed: `openrouter/free` was asked for a strict answer format that doesn't fit our reviews.

### No repeated comments — 2026-12-26
- Fixed: a problem already commented on could be posted again when the AI worded it differently, or when GitHub couldn't be reached to check.
- Review summaries and checks count only new issues and say how many were already reported.
- CodeSage retries when the connection to GitHub drops, instead of failing the first time.

### Layout and roles — 2026-12-25
- Pages fill large monitors and stay centred on ultra-wide screens; before, they stuck to the left.
- Members page explains what owners, admins and members can do.
- Fixed: Settings showed an empty device list when you signed in more than a day ago; it now says why.
- Fixed: Repositories scrolled sideways on phones.

### Preview before posting — 2026-12-25
- Each repository chooses what happens when a review is ready: **Preview first** (the default, also for repositories already connected) or **Post automatically**.
- Previewed reviews stay in CodeSage until an owner or admin clicks **Publish to GitHub**, with a warning when the pull request has newer commits.
- Fixed: restarting the worker could re-run an unfinished pull request review as if it were pasted code.

### Pull request reviews (Phase A) — 2026-12-24
- CodeSage reviews pull requests on GitHub: one review with a summary, inline comments, one-click fixes and a `CodeSage` check.
- One-click fixes are offered only when they can't leave old code behind; other fixes are shown as plain code.
- Pull request reviews have their own page: summary, issues by file, suggested fixes, the reviewed diff and a link to GitHub. Lists show the repo and PR number.
- Repositories page points to the workspace where GitHub is connected, with a Switch button.
- Fixed: graphs overlapping the text in the Overview cards.
- Fixed: a redelivered GitHub webhook could answer with a server error instead of being skipped.

### GitHub App (Phase 2, steps 1–2) — 2026-12-14
- Connect a GitHub account or organization to a workspace; Repositories page lists installations and repos; refresh and uninstall.
- Webhooks: signed deliveries, duplicate-delivery protection, install/suspend/repo changes kept in sync, pull requests queued for review.

### SaaS core (Phase 1) — 2026-12-04 to 2026-12-05
- Sign in with GitHub; email verification; password reset.
- Team workspaces with owner/admin/member roles, email invites and copyable invite links.
- Reviews run in the background with live progress.
- Overview dashboard with real stats and recent activity.
- Settings: profile, sessions, password, email change, account deletion, workspace, per-workspace review preferences, notification emails.
- Notifications inbox with live bell and email alerts for critical issues.
- Rate limits on reviews and sign-in/sign-up/email actions.

### Foundation (Phase 0) — 2026-12-03
- Rebuilt as CodeSage: Next.js + TypeScript monorepo, PostgreSQL, Better Auth.
- AI reviews with Gemini by default and automatic fallback to other providers.
- New landing page, auth pages and dashboard design.
- CI: typecheck, tests and build on every push.
