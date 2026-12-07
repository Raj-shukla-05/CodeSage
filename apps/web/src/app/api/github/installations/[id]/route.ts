import { NextResponse } from 'next/server';
import { prisma } from '@codesage/db';
import { getContext, jsonError } from '@/lib/api';
import { canManage } from '@/lib/workspace';
import { githubApp, syncRepositories } from '@/lib/github';
import { log } from '@/lib/logger';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

/** Owner/admin of the workspace this installation belongs to, or an error response. */
async function guard(params: Params['params']) {
  const ctx = await getContext();
  if (!ctx) return { error: jsonError(401, 'Please sign in first.') };
  if (!canManage(ctx.role)) return { error: jsonError(403, 'Only workspace owners and admins can manage GitHub.') };
  const id = Number((await params).id);
  const inst = Number.isSafeInteger(id)
    ? await prisma.githubInstallation.findFirst({ where: { id, organizationId: ctx.organizationId } })
    : null;
  if (!inst) return { error: jsonError(404, 'Installation not found.') };
  const gh = githubApp();
  if (!gh) return { error: jsonError(503, 'The GitHub App is not configured on this server.') };
  return { ctx, inst, gh };
}

/** Refresh the repository list from GitHub. */
export async function POST(_req: Request, { params }: Params) {
  const g = await guard(params);
  if ('error' in g) return g.error;
  try {
    const count = await syncRepositories(g.gh, g.inst.id);
    return NextResponse.json({ success: true, repositories: count });
  } catch (e) {
    log.error({ err: e, installationId: g.inst.id }, 'github repo sync failed');
    return jsonError(502, 'Couldn’t reach GitHub. If you uninstalled the app there, disconnect it here.');
  }
}

/** Uninstall the app on GitHub and forget the installation. */
export async function DELETE(_req: Request, { params }: Params) {
  const g = await guard(params);
  if ('error' in g) return g.error;
  try {
    await g.gh.deleteInstallation(g.inst.id);
  } catch (e) {
    log.error({ err: e, installationId: g.inst.id }, 'github uninstall failed');
    return jsonError(502, 'GitHub didn’t accept the uninstall. Try again, or uninstall it from GitHub settings.');
  }
  await prisma.githubInstallation.delete({ where: { id: g.inst.id } });
  log.info({ installationId: g.inst.id, organizationId: g.ctx.organizationId, by: g.ctx.user.id }, 'github installation removed');
  return NextResponse.json({ success: true });
}
