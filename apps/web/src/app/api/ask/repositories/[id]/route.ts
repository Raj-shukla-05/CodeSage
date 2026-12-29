import { NextResponse } from 'next/server';
import { prisma } from '@codesage/db';
import { enqueueCodeIndex } from '@codesage/queue';
import { getContext, jsonError } from '@/lib/api';
import { findAskable } from '@/lib/askServer';
import { githubApp } from '@/lib/github';
import { log } from '@/lib/logger';
import { limit, tooManyRequests } from '@/lib/rateLimit';
import { INDEX_LIMIT } from '@/lib/rateLimitCore';
import { canManage } from '@/lib/workspace';

export const dynamic = 'force-dynamic';

const UNAVAILABLE = 'The index can’t be built right now. Please try again shortly.';
type Params = { params: Promise<{ id: string }> };

/** Is there newer code on GitHub than in the index? `newer: null` = GitHub didn't say. */
export async function GET(_req: Request, { params }: Params) {
  const ctx = await getContext();
  if (!ctx) return jsonError(401, 'Please sign in first.');
  const repo = await findAskable(Number((await params).id), ctx.organizationId);
  if (!repo) return jsonError(404, 'Repository not found.');
  const commit = repo.codeIndex?.commit;
  const head = commit ? await githubApp()?.branchHead(repo.installationId, repo.fullName, repo.defaultBranch).catch(() => null) : null;
  return NextResponse.json({ success: true, newer: head ? head !== commit : null });
}

/** Builds or updates the search index (owners and admins only). The worker does the work. */
export async function POST(_req: Request, { params }: Params) {
  const ctx = await getContext();
  if (!ctx) return jsonError(401, 'Please sign in first.');
  if (!canManage(ctx.role)) return jsonError(403, 'Only workspace owners and admins can build the index.');
  if (!githubApp()) return jsonError(503, UNAVAILABLE);
  const repo = await findAskable(Number((await params).id), ctx.organizationId);
  if (!repo) return jsonError(404, 'Repository not found.');
  const limited = await limit(`index:repo:${repo.id}`, INDEX_LIMIT);
  if (!limited.ok) return tooManyRequests(limited, 'index updates of this repository');

  const where = { repositoryId: repo.id };
  await prisma.codeIndex.upsert({ where, create: where, update: { status: 'building', note: null } });
  try {
    await enqueueCodeIndex(where);
  } catch (err) {
    log.error({ ...where, err: err instanceof Error ? err.message : String(err) }, 'could not enqueue code index');
    await prisma.codeIndex.updateMany({ where, data: { status: 'failed', note: UNAVAILABLE } });
    return jsonError(503, UNAVAILABLE);
  }
  log.info({ ...where, organizationId: ctx.organizationId, by: ctx.user.id }, 'code index requested');
  return NextResponse.json({ success: true }, { status: 202 });
}
