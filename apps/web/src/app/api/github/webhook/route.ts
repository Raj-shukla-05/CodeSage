import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@codesage/db';
import { enqueuePrReview, enqueueFeedback, enqueueReply } from '@codesage/queue';
import { githubApp, syncRepositories } from '@/lib/github';
import { handleGithubWebhook } from '@/lib/githubWebhook';
import { log } from '@/lib/logger';
import { notifyReviewLimit } from '@/lib/notifications';
import { limit } from '@/lib/rateLimit';
import { DAY, PR_REVIEW_LIMIT, REPLY_USER_LIMIT } from '@/lib/rateLimitCore';

export const dynamic = 'force-dynamic';

/**
 * GitHub App webhook. Answers fast: anything slow (reviewing a PR) goes on the
 * queue. Unknown or unsigned requests are rejected before anything is stored.
 */
export async function POST(req: NextRequest) {
  const secret = process.env.GITHUB_APP_WEBHOOK_SECRET;
  const gh = githubApp();
  if (!secret || !gh) return NextResponse.json({ ok: false, error: 'webhooks not configured' }, { status: 503 });

  try {
    const result = await handleGithubWebhook(
      {
        rawBody: await req.text(),
        event: req.headers.get('x-github-event'),
        deliveryId: req.headers.get('x-github-delivery'),
        signature: req.headers.get('x-hub-signature-256'),
      },
      {
        secret,
        recordDelivery: async (d) => {
          // ON CONFLICT DO NOTHING: 0 rows inserted means we've seen this delivery.
          const { count } = await prisma.githubWebhookDelivery.createMany({ data: [d], skipDuplicates: true });
          return count === 1;
        },
        forgetDelivery: async (id) => {
          await prisma.githubWebhookDelivery.deleteMany({ where: { id } });
        },
        findInstallation: (id) => prisma.githubInstallation.findUnique({ where: { id }, select: { id: true, suspendedAt: true } }),
        deleteInstallation: async (id) => {
          // Repositories go with it (ON DELETE CASCADE).
          await prisma.githubInstallation.deleteMany({ where: { id } });
        },
        setSuspended: async (id, at) => {
          await prisma.githubInstallation.update({ where: { id }, data: { suspendedAt: at } });
        },
        syncRepositories: async (id, repositorySelection, removedRepoIds) => {
          if (removedRepoIds.length) await prisma.githubRepository.deleteMany({ where: { installationId: id, id: { in: removedRepoIds } } });
          if (repositorySelection) await prisma.githubInstallation.update({ where: { id }, data: { repositorySelection } });
          // GitHub's list is the source of truth (payloads lack branch/url details).
          return syncRepositories(gh, id);
        },
        hasRepository: async (installationId, repositoryId) =>
          (await prisma.githubRepository.count({ where: { id: repositoryId, installationId } })) > 0,
        allowPrReview: async ({ repositoryId, repoFullName }) => {
          if ((await limit(`pr-review:repo:${repositoryId}`, PR_REVIEW_LIMIT)).ok) return true;
          log.warn({ repositoryId }, 'pull request not reviewed: daily limit reached');
          // Tell the person who connected GitHub, once a day.
          if ((await limit(`pr-review-notice:repo:${repositoryId}`, [{ limit: 1, windowMs: DAY, label: 'per day' }])).ok) await notifyReviewLimit(repositoryId, repoFullName);
          return false;
        },
        enqueuePrReview: (data) => enqueuePrReview(data),
        repliesEnabled: async (installationId, repositoryId) =>
          (await prisma.githubRepository.count({ where: { id: repositoryId, installationId, repliesEnabled: true } })) > 0,
        allowQuestion: async (githubUserId) => (await limit(`reply:user:${githubUserId}`, REPLY_USER_LIMIT)).ok,
        enqueueReply: (data) => enqueueReply(data),
        enqueueFeedback: (data, deliveryId) => enqueueFeedback(data, deliveryId),
        log,
      },
    );
    return NextResponse.json(result.body, { status: result.status });
  } catch (err) {
    log.error({ err }, 'github webhook failed');
    // 500 makes the delivery show as failed on GitHub, so it can be redelivered.
    return NextResponse.json({ ok: false, error: 'internal error' }, { status: 500 });
  }
}
