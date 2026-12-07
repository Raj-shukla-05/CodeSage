import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@codesage/db';
import { getContext } from '@/lib/api';
import { canManage } from '@/lib/workspace';
import { callbackUrl, githubApp, STATE_COOKIE, syncRepositories } from '@/lib/github';
import { readState } from '@/lib/githubState';
import { log } from '@/lib/logger';

export const dynamic = 'force-dynamic';

/**
 * GitHub sends the browser here after installing the app (or after the
 * sign-in started with ?mode=link). We never trust installation_id from the
 * URL: we swap `code` for a user token and only link installations GitHub
 * says this user can access.
 */
export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const back = (params: Record<string, string>) => {
    const to = new URL('/app/repositories', url.origin);
    for (const [k, v] of Object.entries(params)) to.searchParams.set(k, v);
    const res = NextResponse.redirect(to);
    res.cookies.delete({ name: STATE_COOKIE, path: '/api/github' });
    return res;
  };

  const q = url.searchParams;
  // An org member without admin rights asked their org owner to approve the install.
  if (q.get('setup_action') === 'request') return back({ notice: 'requested' });

  const gh = githubApp();
  if (!gh) return back({ error: 'not_configured' });

  const ctx = await getContext();
  const state = readState(q.get('state'), process.env.BETTER_AUTH_SECRET!);
  const nonce = req.cookies.get(STATE_COOKIE)?.value;
  if (!ctx || !state || !nonce || state.nonce !== nonce || state.userId !== ctx.user.id) {
    log.warn({ hasState: Boolean(state), hasCtx: Boolean(ctx) }, 'github callback: bad or expired state');
    return back({ error: 'expired' });
  }

  // Still an owner/admin of the workspace the connect was started for?
  const member = await prisma.member.findUnique({
    where: { organizationId_userId: { organizationId: state.organizationId, userId: ctx.user.id } },
    select: { role: true },
  });
  if (!member || !canManage(member.role as 'owner' | 'admin' | 'member')) return back({ error: 'forbidden' });

  const code = q.get('code');
  if (!code) return back({ error: 'cancelled' });

  try {
    const token = await gh.exchangeCode(code, callbackUrl());
    const mine = await gh.userInstallations(token);
    const wanted = q.get('installation_id');
    const targets = wanted ? mine.filter((i) => String(i.id) === wanted) : mine;
    if (wanted && targets.length === 0) return back({ error: 'not_yours' });
    // Sign-in only, and the app isn't installed anywhere this user can see: go install it.
    if (targets.length === 0) return NextResponse.redirect(new URL('/api/github/install', url.origin));

    let linked = 0;
    const elsewhere: string[] = [];
    for (const inst of targets) {
      const existing = await prisma.githubInstallation.findUnique({ where: { id: inst.id }, select: { organizationId: true } });
      if (existing && existing.organizationId !== state.organizationId) {
        elsewhere.push(inst.account.login);
        continue;
      }
      const data = {
        organizationId: state.organizationId,
        accountLogin: inst.account.login,
        accountId: inst.account.id,
        accountType: inst.account.type,
        repositorySelection: inst.repository_selection,
        suspendedAt: inst.suspended_at ? new Date(inst.suspended_at) : null,
      };
      await prisma.githubInstallation.upsert({
        where: { id: inst.id },
        create: { id: inst.id, ...data, installedById: ctx.user.id },
        update: data,
      });
      const repos = await syncRepositories(gh, inst.id);
      linked++;
      log.info({ installationId: inst.id, account: inst.account.login, organizationId: state.organizationId, repos }, 'github installation linked');
    }
    return back({ ...(linked ? { connected: String(linked) } : {}), ...(elsewhere.length ? { elsewhere: elsewhere.join(',') } : {}) });
  } catch (e) {
    log.error({ err: e }, 'github callback failed');
    return back({ error: 'github' });
  }
}
