import { Queue, type JobsOptions } from 'bullmq';
import { createRedis } from './connection';
import { withQueueTimeout } from './timeout';

export const PR_COMMENT_QUEUE = 'pr-comments';

/** Someone asked "/codesage ..." in a pull request comment. */
export interface ReplyJobData {
  installationId: number;
  repositoryId: number;
  repoFullName: string;
  number: number;
  prTitle: string;
  commentId: number;
  commentUrl: string;
  createdAt: string;
  /** First comment of the thread on the diff; null for the pull request's main conversation. */
  threadId: number | null;
  question: string;
  authorLogin: string;
}

/** Read the 👍/👎 on our comments of one pull request. */
export interface FeedbackJobData {
  installationId: number;
  repositoryId: number;
  repoFullName: string;
  number: number;
}

/** The job name says which one it is. */
export type PrCommentJob = { name: 'reply'; data: ReplyJobData } | { name: 'feedback'; data: FeedbackJobData };

const JOB_OPTIONS: JobsOptions = {
  attempts: 3,
  backoff: { type: 'exponential', delay: 5_000 },
  removeOnComplete: { age: 60 * 60 * 24 * 7 },
  removeOnFail: { age: 60 * 60 * 24 * 14 },
};

const g = globalThis as unknown as { prCommentQueue?: Queue<PrCommentJob['data']> };

function getPrCommentQueue(): Queue<PrCommentJob['data']> {
  g.prCommentQueue ??= new Queue<PrCommentJob['data']>(PR_COMMENT_QUEUE, { connection: createRedis() });
  return g.prCommentQueue;
}

export function enqueueFeedback(data: FeedbackJobData, deliveryId: string, timeoutMs = 5_000) {
  return withQueueTimeout(getPrCommentQueue().add('feedback', data, { ...JOB_OPTIONS, jobId: `feedback-${deliveryId}` }), timeoutMs);
}

/** One answer per comment: the comment is the job id. */
export function enqueueReply(data: ReplyJobData, timeoutMs = 5_000) {
  const jobId = `reply-${data.threadId === null ? 'pr' : 'diff'}-${data.commentId}`;
  return withQueueTimeout(getPrCommentQueue().add('reply', data, { ...JOB_OPTIONS, jobId }), timeoutMs);
}
