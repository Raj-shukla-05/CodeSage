import { toNextJsHandler } from 'better-auth/next-js';
import { auth } from '@/lib/auth';
import { limit, tooManyRequests } from '@/lib/rateLimit';
import { authRuleFor, clientIp } from '@/lib/rateLimitCore';

const handler = toNextJsHandler(auth);

export const GET = handler.GET;

/** Per-IP limits on sign-in, sign-up, email links and invites, then Better Auth. */
export async function POST(req: Request) {
  const path = new URL(req.url).pathname.replace(/^\/api\/auth/, '');
  const rule = authRuleFor(path);
  if (rule) {
    const result = await limit(`auth:${rule.name}:ip:${clientIp(req.headers)}`, rule.windows);
    if (!result.ok) return tooManyRequests(result, 'attempts');
  }
  return handler.POST(req);
}
