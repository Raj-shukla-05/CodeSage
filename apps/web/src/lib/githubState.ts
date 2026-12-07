import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * The `state` we send to GitHub and get back on the callback. It says which
 * user started the connect and for which workspace, is signed with
 * BETTER_AUTH_SECRET, expires after 10 minutes, and carries a nonce that must
 * match a cookie in the same browser (so a link can't be replayed elsewhere).
 */
export interface GithubState { organizationId: string; userId: string; nonce: string; expiresAt: number }

export const STATE_TTL_MS = 10 * 60_000;

const sign = (data: string, secret: string) => createHmac('sha256', secret).update(data).digest('base64url');

export function createState(organizationId: string, userId: string, secret: string, now = Date.now()) {
  const state: GithubState = { organizationId, userId, nonce: randomBytes(16).toString('base64url'), expiresAt: now + STATE_TTL_MS };
  const data = Buffer.from(JSON.stringify(state)).toString('base64url');
  return { value: `${data}.${sign(data, secret)}`, state };
}

/** Returns the state if the signature is valid and it hasn't expired, else null. */
export function readState(value: string | null | undefined, secret: string, now = Date.now()): GithubState | null {
  if (!value) return null;
  const [data, sig] = value.split('.');
  if (!data || !sig) return null;
  const expected = Buffer.from(sign(data, secret));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const state = JSON.parse(Buffer.from(data, 'base64url').toString()) as GithubState;
    return state.expiresAt > now ? state : null;
  } catch {
    return null;
  }
}
