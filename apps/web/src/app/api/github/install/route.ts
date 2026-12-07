import { NextResponse } from 'next/server';
import { getContext, jsonError } from '@/lib/api';
import { canManage } from '@/lib/workspace';
import { callbackUrl, githubApp, STATE_COOKIE } from '@/lib/github';
import { createState, STATE_TTL_MS } from '@/lib/githubState';

export const dynamic = 'force-dynamic';

/**
 * Starts connecting GitHub to the active workspace.
 * ?mode=install (default): GitHub's "install app" page.
 * ?mode=link: just sign in with GitHub to link an installation that already exists.
 */
export async function GET(req: Request) {
  const ctx = await getContext();
  if (!ctx) return jsonError(401, 'Please sign in first.');
  if (!canManage(ctx.role)) return jsonError(403, 'Only workspace owners and admins can connect GitHub.');
  const gh = githubApp();
  if (!gh) return jsonError(503, 'The GitHub App is not configured on this server.');

  const { value, state } = createState(ctx.organizationId, ctx.user.id, process.env.BETTER_AUTH_SECRET!);
  const link = new URL(req.url).searchParams.get('mode') === 'link';
  const res = NextResponse.redirect(link ? gh.authorizeUrl(value, callbackUrl()) : gh.installUrl(value));
  res.cookies.set(STATE_COOKIE, state.nonce, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/api/github',
    maxAge: STATE_TTL_MS / 1000,
  });
  return res;
}
