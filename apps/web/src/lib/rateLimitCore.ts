/** The web app's limits: plans, sign-in, webhooks. The counting itself is shared with the worker. */
import { DAY, HOUR, MINUTE, type Window } from '@codesage/queue/limits';

export * from '@codesage/queue/limits';

/** "40s", "12 min", "3 h" — for "try again in …" messages. */
export function formatWait(ms: number): string {
  const s = Math.max(1, Math.ceil(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.ceil(s / 60);
  if (m < 60) return `${m} min`;
  return `${Math.ceil(m / 60)} h`;
}

// ---- Plans and rules ----------------------------------------------------

export type Plan = 'free' | 'pro';

/** Review limits per plan. Billing (Phase 5) will assign plans; everyone is free for now. */
export const PLAN_REVIEW_LIMITS: Record<Plan, Window[]> = {
  free: [
    { limit: 10, windowMs: MINUTE, label: 'per minute' },
    { limit: 50, windowMs: DAY, label: 'per day' },
  ],
  pro: [
    { limit: 30, windowMs: MINUTE, label: 'per minute' },
    { limit: 1000, windowMs: DAY, label: 'per day' },
  ],
};

/** Pull request reviews per repository. On a public one anybody can open pull requests, and each review costs money. */
export const PR_REVIEW_LIMIT: Window[] = [{ limit: 50, windowMs: DAY, label: 'per day' }];

/** /codesage questions per GitHub user. The worker also limits them per repository. */
export const REPLY_USER_LIMIT: Window[] = [{ limit: 5, windowMs: MINUTE, label: 'per minute' }];

/** Questions on /app/ask per user: each one costs up to four AI requests. */
export const ASK_USER_LIMIT: Window[] = [
  { limit: 5, windowMs: MINUTE, label: 'per minute' },
  { limit: 20, windowMs: DAY, label: 'per day' },
];

/** The same questions per repository, whoever asks. */
export const ASK_REPO_LIMIT: Window[] = [{ limit: 50, windowMs: DAY, label: 'per day' }];

/** Building or updating the search index of a repository. */
export const INDEX_LIMIT: Window[] = [{ limit: 10, windowMs: DAY, label: 'per day' }];

/** Per-IP limits on Better Auth endpoints (path after /api/auth). */
export const AUTH_IP_LIMITS: { paths: string[]; name: string; windows: Window[] }[] = [
  { name: 'sign-in', paths: ['/sign-in/email', '/sign-in/social'], windows: [{ limit: 10, windowMs: MINUTE, label: 'per minute' }] },
  { name: 'sign-up', paths: ['/sign-up/email'], windows: [{ limit: 5, windowMs: HOUR, label: 'per hour' }] },
  {
    name: 'email-links',
    paths: ['/request-password-reset', '/forget-password', '/send-verification-email', '/change-email'],
    windows: [{ limit: 5, windowMs: HOUR, label: 'per hour' }],
  },
  { name: 'invite', paths: ['/organization/invite-member'], windows: [{ limit: 20, windowMs: HOUR, label: 'per hour' }] },
];

export function authRuleFor(path: string) {
  return AUTH_IP_LIMITS.find((r) => r.paths.includes(path)) ?? null;
}

/** Client IP from proxy headers (Vercel and most proxies set x-forwarded-for). */
export function clientIp(h: { get(name: string): string | null }): string {
  const fwd = h.get('x-forwarded-for');
  if (fwd) return fwd.split(',')[0]!.trim() || 'unknown';
  return h.get('x-real-ip')?.trim() || 'unknown';
}
