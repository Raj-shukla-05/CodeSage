# 0006 — Unverified users can sign in but not run reviews

**Status:** accepted (2026-12-04)

**Decision:** Sign-in works before email verification, but `POST /api/review` returns 403 until verified. A banner offers to resend the link. Invitations also require a verified email.

**Consequences:** Low friction at sign-up while protecting AI spend and keeping account linking safe.
