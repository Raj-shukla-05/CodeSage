import { Queue, type JobsOptions } from 'bullmq';
import { createRedis } from './connection';

export const PR_REVIEW_QUEUE = 'pr-reviews';

/** One pull request at one commit, as reported by a GitHub webhook. */
export interface PullRequestJobData {
  installationId: number;
  repositoryId: number;
  repoFullName: string;
  number: number;
  headSha: string;
  baseSha: string;
  title: string;
  authorLogin: string;
  action: string;
  deliveryId: string;
}

export const PR_REVIEW_JOB_OPTIONS: JobsOptions = {
  attempts: 3,
  backoff: { type: 'exponential', delay: 10_000 },
  removeOnComplete: { age: 60 * 60 * 24 * 7 },
  removeOnFail: { age: 60 * 60 * 24 * 14 },
};

/** Start of every job id (and review.externalId) of one pull request. */
export const prJobPrefix = (d: Pick<PullRequestJobData, 'repositoryId' | 'number'>) => `pr-${d.repositoryId}-${d.number}-`;

/** Same PR at the same commit = same job, so a repeated event can't queue it twice. */
export const prJobId = (d: Pick<PullRequestJobData, 'repositoryId' | 'number' | 'headSha'>) => `${prJobPrefix(d)}${d.headSha}`;

const g = globalThis as unknown as { prReviewQueue?: Queue<PullRequestJobData> };

export function getPrReviewQueue(): Queue<PullRequestJobData> {
  g.prReviewQueue ??= new Queue<PullRequestJobData>(PR_REVIEW_QUEUE, { connection: createRedis() });
  return g.prReviewQueue;
}

/** Adds a PR review job; gives up after `timeoutMs` so a webhook never hangs while Redis is down. */
export async function enqueuePrReview(data: PullRequestJobData, timeoutMs = 5_000) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Queue unavailable: no response from Redis in ${timeoutMs}ms`)), timeoutMs);
  });
  try {
    return await Promise.race([getPrReviewQueue().add('pr-review', data, { ...PR_REVIEW_JOB_OPTIONS, jobId: prJobId(data) }), timeout]);
  } finally {
    clearTimeout(timer);
  }
}
