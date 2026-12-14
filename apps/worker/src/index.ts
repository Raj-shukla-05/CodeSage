import { UnrecoverableError, Worker } from 'bullmq';
import { prisma, type Prisma } from '@codesage/db';
import { reviewCode, reviewPreferencesSchema } from '@codesage/ai';
import { createLogger } from '@codesage/logger';
import { PR_REVIEW_QUEUE, REVIEW_QUEUE, createRedis, enqueueReview, getReviewQueue, publishReviewEvent, type PullRequestJobData, type ReviewJobData } from '@codesage/queue';
import { cleanupNotifications, notify } from '@codesage/notify';
import { loadEnv } from './env';
import { PermanentReviewError, processReview } from './processReview';

const log = createLogger('worker');
const env = loadEnv();
const publisher = createRedis();

const worker = new Worker<ReviewJobData>(
  REVIEW_QUEUE,
  async (job) => {
    const max = job.opts.attempts ?? 1;
    const number = job.attemptsMade + 1;
    const base = typeof job.opts.backoff === 'object' ? (job.opts.backoff.delay ?? 5_000) : 5_000;
    try {
      return await processReview(
        job.data.reviewId,
        { number, max, nextDelayMs: base * 2 ** (number - 1) },
        {
          loadReview: (id) =>
            prisma.review.findUnique({ where: { id }, select: { id: true, status: true, originalCode: true, language: true, organizationId: true, userId: true } }),
          loadPreferences: async (organizationId) => {
            const row = await prisma.reviewSettings.findUnique({ where: { organizationId } });
            // Re-validate stored settings; anything odd falls back to defaults.
            const parsed = row && reviewPreferencesSchema.safeParse(row);
            return parsed && parsed.success ? parsed.data : null;
          },
          updateReview: (id, data) => prisma.review.update({ where: { id }, data: data as Prisma.ReviewUpdateInput }),
          runReview: (code, language, preferences) => reviewCode(code, language, { preferences }),
          publish: (id, event) => publishReviewEvent(id, event, publisher),
          notify: (n) => notify(n, { publisher, log }),
          log: log.child({ jobId: job.id }),
        },
      );
    } catch (err) {
      // Tell BullMQ not to retry setup problems.
      if (err instanceof PermanentReviewError) throw new UnrecoverableError(err.message);
      throw err;
    }
  },
  { connection: createRedis(), concurrency: env.WORKER_CONCURRENCY },
);

worker.on('ready', () => log.info({ queue: REVIEW_QUEUE, concurrency: env.WORKER_CONCURRENCY }, 'worker ready'));
worker.on('error', (err) => log.error({ err: err.message }, 'worker error'));

// Pull requests from GitHub webhooks. Placeholder until the PR review itself
// (fetch diff, review, post comments) is built: it only logs the job.
const prWorker = new Worker<PullRequestJobData>(
  PR_REVIEW_QUEUE,
  async (job) => {
    const { repoFullName, number, headSha, action } = job.data;
    log.info({ jobId: job.id, repo: repoFullName, pr: number, sha: headSha.slice(0, 7), action }, 'pull request received (review not built yet)');
  },
  { connection: createRedis(), concurrency: env.WORKER_CONCURRENCY },
);
prWorker.on('error', (err) => log.error({ err: err.message }, 'pr worker error'));

/**
 * Reviews left "queued"/"running" with no job (e.g. Redis was wiped, or the
 * web app saved the review but couldn't enqueue) get re-queued on start.
 * The job id is the review id, so live jobs aren't duplicated.
 */
async function requeueOrphans() {
  const stuck = await prisma.review.findMany({
    where: { status: { in: ['queued', 'running'] } },
    select: { id: true },
    take: 500,
  });
  let requeued = 0;
  for (const { id } of stuck) {
    const job = await getReviewQueue().getJob(id);
    if (!job || (await job.isFailed()) || (await job.isCompleted())) {
      if (job) await job.remove().catch(() => {});
      await prisma.review.update({ where: { id }, data: { status: 'queued' } });
      await enqueueReview(id);
      requeued += 1;
    }
  }
  if (requeued) log.warn({ requeued }, 're-queued reviews that had no job');
}
requeueOrphans().catch((err) => log.error({ err: err.message }, 'orphan check failed'));

// Delete old read notifications on start and once a day.
async function cleanup() {
  const removed = await cleanupNotifications();
  if (removed) log.info({ removed }, 'deleted old read notifications');
  // Webhook delivery ids only need to outlive GitHub's redelivery window.
  const { count } = await prisma.githubWebhookDelivery.deleteMany({ where: { receivedAt: { lt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } } });
  if (count) log.info({ removed: count }, 'deleted old webhook deliveries');
}
cleanup().catch((err) => log.error({ err: err.message }, 'notification cleanup failed'));
const cleanupTimer = setInterval(() => cleanup().catch((err) => log.error({ err: err.message }, 'notification cleanup failed')), 24 * 60 * 60 * 1000);
cleanupTimer.unref();

// Finish in-flight jobs before exiting (deploys, Ctrl+C).
let stopping = false;
async function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  log.info({ signal }, 'shutting down, waiting for running jobs');
  await Promise.all([worker.close(), prWorker.close()]);
  await getReviewQueue().close();
  await publisher.quit();
  await prisma.$disconnect();
  log.info('worker stopped');
  process.exit(0);
}
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
