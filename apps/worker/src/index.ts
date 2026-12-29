import { UnrecoverableError, Worker } from 'bullmq';
import { prisma, type Prisma } from '@codesage/db';
import { answerPrQuestion, askAboutRepository, resolveEscalation, resolveModels, resolveSecondReviewer, reviewCode, reviewPreferencesSchema, reviewPullRequest, type AiCall, type AiTask } from '@codesage/ai';
import { createGithubApp, loadGithubAppConfig } from '@codesage/github';
import { createLogger } from '@codesage/logger';
import { checkLimits, CODE_INDEX_QUEUE, DAY, PR_COMMENT_QUEUE, PR_REVIEW_QUEUE, REPO_QUESTION_QUEUE, RedisStore, REVIEW_QUEUE, createRedis, enqueueCodeIndex, enqueueReview, getReviewQueue, prJobId, prJobPrefix, publishReviewEvent, type CodeIndexJobData, type PullRequestJobData, type FeedbackJobData, type PrCommentJob, type ReplyJobData, type RepoQuestionJobData, type ReviewJobData } from '@codesage/queue';
import { cleanupNotifications, notify } from '@codesage/notify';
import { loadEnv } from './env';
import { PermanentReviewError, processReview } from './processReview';
import { collectFeedback } from './pr/collectFeedback';
import { answerQuestion } from './pr/answerQuestion';
import { lintFiles } from './pr/lint';
import { createOsv } from './pr/osv';
import { analyseArchive } from './pr/related';
import { processPullRequest } from './pr/processPullRequest';
import { createSecondReviewer } from './pr/secondReviewer';
import { answerFromCode } from './search/answer';
import { answerRepoQuestion } from './search/answerJob';
import { buildIndex } from './search/buildIndex';
import { createEmbedder } from './search/embed';
import { splitArchive } from './search/pieces';
import { createIndexStore } from './search/store';

const log = createLogger('worker');
const env = loadEnv();
const publisher = createRedis();

/** The workspace's review preferences; anything odd in the stored row falls back to defaults. */
async function loadPreferences(organizationId: string) {
  const row = await prisma.reviewSettings.findUnique({ where: { organizationId } });
  const parsed = row && reviewPreferencesSchema.safeParse(row);
  return parsed && parsed.success ? parsed.data : null;
}

const saveCall = (task: AiTask) => (call: AiCall, review: { id: string; organizationId: string }) =>
  prisma.aiCall.create({ data: { ...call, task, reviewId: review.id, organizationId: review.organizationId } });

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
            prisma.review.findUnique({ where: { id }, select: { id: true, status: true, originalCode: true, language: true, organizationId: true, userId: true, detectedIssues: true } }),
          loadPreferences,
          updateReview: (id, data) => prisma.review.update({ where: { id }, data: data as Prisma.ReviewUpdateInput }),
          runReview: (code, language, preferences, onCall) => reviewCode(code, language, { preferences, onCall }),
          saveCall: saveCall('review'),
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

const findAdvisories = createOsv();
const escalation = resolveEscalation(process.env);
if (escalation) log.info({ provider: escalation.provider, model: escalation.modelId }, 'poor answers get a second opinion');
else if (process.env.AI_ESCALATION_MODEL) log.warn('AI_ESCALATION_MODEL is ignored: use "provider:model", with that provider\'s key set and not a free model');

const secondModel = resolveSecondReviewer(process.env);
const secondReviewer = createSecondReviewer(resolveModels(process.env, 'pr')[0], secondModel);
if (secondReviewer) log.info({ provider: secondModel?.provider, model: secondModel?.modelId }, 'second reviewer available for public repositories');
else if (process.env.AI_SECOND_REVIEWER && process.env.AI_SECOND_REVIEWER !== 'none') log.warn('AI_SECOND_REVIEWER is ignored: use "provider:model", with that provider\'s key set and not the main provider');

worker.on('ready', () => log.info({ queue: REVIEW_QUEUE, concurrency: env.WORKER_CONCURRENCY }, 'worker ready'));
worker.on('error', (err) => log.error({ err: err.message }, 'worker error'));

// Pull requests from GitHub webhooks: review the diff and post on GitHub.
const githubConfig = loadGithubAppConfig();
const github = githubConfig ? createGithubApp(githubConfig) : null;
if (!github) log.warn('GitHub App not configured: pull request jobs will be skipped');

/** Stores the 👍/👎 on our comments of one pull request. */
async function readFeedback(job: FeedbackJobData) {
  if (!github) return 0;
  const installation = await prisma.githubInstallation.findUnique({ where: { id: job.installationId }, select: { organizationId: true, suspendedAt: true } });
  if (!installation || installation.suspendedAt) return 0;
  const { organizationId } = installation;
  return collectFeedback(job, {
    github,
    save: ({ commentId, up, down, ...rest }) =>
      prisma.reviewCommentFeedback.upsert({
        where: { commentId },
        create: { commentId, up, down, ...rest, organizationId, repositoryId: job.repositoryId, prNumber: job.number },
        update: { up, down },
      }),
  });
}

const prWorker = new Worker<PullRequestJobData>(
  PR_REVIEW_QUEUE,
  async (job) => {
    const jobLog = log.child({ jobId: job.id });
    if (!github) {
      jobLog.warn('GitHub App not configured, skipping pull request');
      return 'skipped';
    }
    const max = job.opts.attempts ?? 1;
    const number = job.attemptsMade + 1;
    const base = typeof job.opts.backoff === 'object' ? (job.opts.backoff.delay ?? 10_000) : 10_000;
    try {
      const result = await processPullRequest(job.id ?? prJobId(job.data), job.data, { number, max, nextDelayMs: base * 2 ** (number - 1) }, {
        loadInstallation: async (id) => {
          const row = await prisma.githubInstallation.findUnique({ where: { id }, select: { organizationId: true, installedById: true, suspendedAt: true } });
          if (!row) return null;
          // The installer may have deleted their account since.
          const installer = row.installedById ? await prisma.user.findUnique({ where: { id: row.installedById }, select: { id: true } }) : null;
          return { organizationId: row.organizationId, installedById: installer?.id ?? null, suspended: row.suspendedAt !== null };
        },
        loadRepository: (id) => prisma.githubRepository.findUnique({ where: { id }, select: { private: true, reviewMode: true, secondReviewer: true } }),
        loadPreferences,
        upsertReview: (externalId, data) =>
          prisma.review.upsert({
            where: { externalId },
            create: { externalId, status: 'queued', ...(data as Omit<Prisma.ReviewUncheckedCreateInput, 'externalId'>) },
            update: {},
            select: { id: true, status: true },
          }),
        updateReview: (id, data) => prisma.review.update({ where: { id }, data: data as Prisma.ReviewUpdateInput }),
        lastPostedSha: async (pr, organizationId) => {
          const row = await prisma.review.findFirst({
            where: { organizationId, externalId: { startsWith: prJobPrefix(pr) }, status: 'done', githubUrl: { not: null } },
            orderBy: { createdAt: 'desc' },
            select: { headSha: true },
          });
          return row?.headSha ?? null;
        },
        github,
        runReview: (input, opts) => reviewPullRequest(input, opts),
        secondReviewer,
        findAdvisories,
        lint: lintFiles,
        analyse: analyseArchive,
        saveCall: saveCall('pr'),
        notify: (n) => notify(n, { publisher, log }),
        log: jobLog,
        appUrl: env.BETTER_AUTH_URL,
        maxComments: env.PR_MAX_COMMENTS,
      });
      // A good moment to look at the reactions on earlier comments. The review is done either way.
      if (result === 'done') await readFeedback(job.data).catch((err) => jobLog.warn({ err: err instanceof Error ? err.message : String(err) }, 'could not read reactions'));
      return result;
    } catch (err) {
      if (err instanceof PermanentReviewError) throw new UnrecoverableError(err.message);
      throw err;
    }
  },
  // PR reviews are heavier than paste reviews (and may run on a local model): fewer at once.
  { connection: createRedis(), concurrency: Math.max(1, Math.ceil(env.WORKER_CONCURRENCY / 2)) },
);
prWorker.on('error', (err) => log.error({ err: err.message }, 'pr worker error'));

/** Answers per repository per day; people are limited per minute by the webhook route. */
const REPLIES_PER_DAY = 30;
const limits = new RedisStore(publisher);
const daily = (limit: number) => [{ limit, windowMs: DAY, label: 'per day' }];

// Questions asked with /codesage in pull request comments, and reactions to read when one is closed.
const commentWorker = new Worker<PrCommentJob['data']>(
  PR_COMMENT_QUEUE,
  async (job) => {
    if (!github) return 'skipped';
    if (job.name === 'feedback') return readFeedback(job.data);
    return answerQuestion(job.data as ReplyJobData, { number: job.attemptsMade + 1, max: job.opts.attempts ?? 1, nextDelayMs: 0 }, {
      loadInstallation: async (id) => {
        const row = await prisma.githubInstallation.findUnique({ where: { id }, select: { organizationId: true, suspendedAt: true } });
        return row && { organizationId: row.organizationId, suspended: row.suspendedAt !== null };
      },
      loadRepository: (id) => prisma.githubRepository.findUnique({ where: { id }, select: { private: true, repliesEnabled: true } }),
      takeQuota: async (id) => {
        if ((await checkLimits(limits, `reply:repo:${id}`, daily(REPLIES_PER_DAY))).ok) return 'ok';
        return (await checkLimits(limits, `reply-notice:repo:${id}`, daily(1))).ok ? 'notice' : 'silent';
      },
      github,
      answer: answerPrQuestion,
      saveCall: (call, organizationId) => prisma.aiCall.create({ data: { ...call, task: 'chat', organizationId } }),
      log: log.child({ jobId: job.id }),
    });
  },
  { connection: createRedis(), concurrency: 2 },
);
commentWorker.on('error', (err) => log.error({ err: err.message }, 'comment worker error'));

// Searchable copies of public repositories. One at a time: embedding uses the whole processor.
const allRepositories = createIndexStore(prisma);
const indexStore: typeof allRepositories = {
  ...allRepositories,
  // Only called when GitHub says the repository is private now: the page should know that too.
  remove: async (id) => {
    await allRepositories.remove(id);
    await prisma.githubRepository.updateMany({ where: { id }, data: { private: true } });
  },
};
const embedder = createEmbedder();
const indexWorker = new Worker<CodeIndexJobData>(
  CODE_INDEX_QUEUE,
  async (job) => {
    if (!github) return 'skipped';
    return buildIndex(job.data.repositoryId, { number: job.attemptsMade + 1, max: job.opts.attempts ?? 1 }, {
      loadRepository: async (id) => {
        const row = await prisma.githubRepository.findUnique({ where: { id }, select: { installationId: true, fullName: true, defaultBranch: true, installation: { select: { suspendedAt: true } } } });
        return row && { installationId: row.installationId, fullName: row.fullName, defaultBranch: row.defaultBranch, suspended: row.installation.suspendedAt !== null };
      },
      github,
      split: splitArchive,
      store: indexStore,
      embedder,
      maxPieces: env.CODE_INDEX_MAX_PIECES,
      log: log.child({ jobId: job.id }),
    });
  },
  { connection: createRedis(), concurrency: 1 },
);
indexWorker.on('error', (err) => log.error({ err: err.message }, 'index worker error'));
indexWorker.on('failed', (job, err) => log.warn({ jobId: job?.id, attempt: job?.attemptsMade, err: err.message }, 'code index job failed'));

// Questions from the page /app/ask.
const questionWorker = new Worker<RepoQuestionJobData>(
  REPO_QUESTION_QUEUE,
  async (job) => {
    if (!github) return 'skipped';
    const jobLog = log.child({ jobId: job.id });
    return answerRepoQuestion(job.data.questionId, { number: job.attemptsMade + 1, max: job.opts.attempts ?? 1 }, {
      load: async (id) => {
        const row = await prisma.repoQuestion.findUnique({ where: { id }, include: { repository: { include: { installation: true } } } });
        if (!row) return null;
        const { fullName, installationId, installation } = row.repository;
        return { ...row, repository: { fullName, installationId, organizationId: installation.organizationId, suspended: installation.suspendedAt !== null } };
      },
      // updateMany: the question may have been deleted with its workspace meanwhile.
      update: (id, data) => prisma.repoQuestion.updateMany({ where: { id }, data: data as Prisma.RepoQuestionUncheckedUpdateManyInput }),
      isPrivate: github.isPrivate,
      store: indexStore,
      answer: (repositoryId, question, opts) =>
        answerFromCode(repositoryId, question, { store: indexStore, embedder, ask: askAboutRepository, onError: (err) => jobLog.warn({ err: err instanceof Error ? err.message : String(err) }, 'searching by meaning failed, words only'), ...opts }),
      saveCall: (call, organizationId) => prisma.aiCall.create({ data: { ...call, task: 'ask', organizationId } }),
      log: jobLog,
    });
  },
  { connection: createRedis(), concurrency: 2 },
);
questionWorker.on('error', (err) => log.error({ err: err.message }, 'question worker error'));

/** Work the page still shows as running although its job is gone (e.g. Redis was wiped). */
async function recoverSearch() {
  const building = await prisma.codeIndex.findMany({ where: { status: 'building' }, select: { repositoryId: true } });
  // Does nothing for the ones that still have a job.
  for (const { repositoryId } of building) await enqueueCodeIndex({ repositoryId });
  await prisma.repoQuestion.updateMany({
    where: { status: { in: ['queued', 'running'] }, createdAt: { lt: new Date(Date.now() - 15 * 60_000) } },
    data: { status: 'failed', step: null, error: 'This question got lost. Please ask again.', finishedAt: new Date() },
  });
}
recoverSearch().catch((err) => log.error({ err: err.message }, 'search recovery failed'));

/**
 * Reviews left "queued"/"running" with no job (e.g. Redis was wiped, or the
 * web app saved the review but couldn't enqueue) get re-queued on start.
 * The job id is the review id, so live jobs aren't duplicated.
 */
async function requeueOrphans() {
  const stuck = await prisma.review.findMany({
    // Pull request reviews have their own queue; running one here would treat the diff as pasted code.
    where: { source: 'paste', status: { in: ['queued', 'running'] } },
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
  await Promise.all([worker.close(), prWorker.close(), commentWorker.close(), indexWorker.close(), questionWorker.close()]);
  await getReviewQueue().close();
  await publisher.quit();
  await prisma.$disconnect();
  log.info('worker stopped');
  process.exit(0);
}
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
