# 0003 — Better Auth for auth and workspaces

**Status:** accepted (2026-12-03)

**Decision:** Better Auth with the Prisma adapter: email/password, GitHub OAuth with account linking, email verification, password reset, organization plugin for workspaces, change email, delete account.

**Consequences:** Less custom security code. Some behaviours are plugin-driven (e.g. the active workspace must be set in `session.create.after`; invitations are hidden from unverified users).
