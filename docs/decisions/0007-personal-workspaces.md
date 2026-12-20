# 0007 — Every user has a personal workspace

**Status:** accepted (2026-12-04)

**Decision:** Creating a user creates `personal_<userId>` (metadata `{"personal":true}`). It can't be deleted or receive invites. Teams are extra workspaces with owner/admin/member roles. Reviews, settings and GitHub installations belong to a workspace.

**Consequences:** One data model for solo users and teams. Deleting an account removes the personal workspace and solo teams; sole owners of teams with members must transfer first.
