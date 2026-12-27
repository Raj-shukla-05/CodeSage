import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@codesage/db';
import { getContext, jsonError } from '@/lib/api';
import { githubApp } from '@/lib/github';
import { log } from '@/lib/logger';
import { publishReview } from '@/lib/publishReview';
import { findInWorkspace, getReviewUsage, toReviewDto } from '@/lib/reviews';
import { canManage } from '@/lib/workspace';

export const dynamic = 'force-dynamic';

const bodySchema = z.object({ allowOutdated: z.boolean().default(false) });
/** A claim older than this was left behind by a crash and can be taken over. */
const STALE_CLAIM_MS = 5 * 60_000;

/** Post a previewed pull request review on GitHub (owners and admins only). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getContext();
  if (!ctx) return jsonError(401, 'Please sign in first.');
  const found = await findInWorkspace((await params).id, ctx.user.id);
  if (!found) return jsonError(404, 'Review not found.');
  if (!canManage(found.role)) return jsonError(403, 'Only workspace owners and admins can publish reviews.');
  const body = bodySchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return jsonError(400, 'Invalid request.');
  const github = githubApp();
  if (!github) return jsonError(503, 'The GitHub App is not configured on this server.');

  const result = await publishReview(found.review, body.data, {
    loadTarget: async (id, organizationId) => {
      const repo = await prisma.githubRepository.findFirst({ where: { id, installation: { organizationId } }, include: { installation: true } });
      return repo && { installationId: repo.installationId, repo: repo.fullName, suspended: repo.installation.suspendedAt !== null };
    },
    claim: async (id) => {
      const stale = new Date(Date.now() - STALE_CLAIM_MS);
      const { count } = await prisma.review.updateMany({
        where: { id, OR: [{ publishState: 'preview' }, { publishState: 'publishing', publishClaimedAt: { lt: stale } }] },
        data: { publishState: 'publishing', publishClaimedAt: new Date() },
      });
      return count === 1;
    },
    release: (id) => prisma.review.updateMany({ where: { id, publishState: 'publishing' }, data: { publishState: 'preview' } }),
    markPublished: (id, githubUrl) => prisma.review.updateMany({ where: { id }, data: { publishState: 'published', githubUrl } }),
    github,
    log,
  });
  if (!result.ok) return NextResponse.json({ success: false, error: result.error, code: result.code }, { status: result.status });

  log.info({ reviewId: found.review.id, organizationId: found.review.organizationId, by: ctx.user.id }, 'pull request review published');
  const usage = await getReviewUsage(found.review.id, found.role);
  return NextResponse.json({ success: true, review: toReviewDto({ ...found.review, publishState: 'published', githubUrl: result.githubUrl }, found.role, usage) });
}
