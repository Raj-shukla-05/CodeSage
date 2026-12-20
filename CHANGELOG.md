# Changelog

User-visible changes. Format: [Keep a Changelog](https://keepachangelog.com/). Not released yet, so everything sits under "Unreleased", grouped by milestone.

## [Unreleased]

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
