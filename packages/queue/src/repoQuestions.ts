import { Queue, type JobsOptions } from 'bullmq';
import { createRedis } from './connection';
import { withQueueTimeout } from './timeout';

export const REPO_QUESTION_QUEUE = 'repo-questions';

/** Answer one question from /app/ask. Everything else is in the row. */
export interface RepoQuestionJobData {
  questionId: string;
}

const JOB_OPTIONS: JobsOptions = {
  // Every try can cost four AI requests.
  attempts: 2,
  backoff: { type: 'fixed', delay: 5_000 },
  removeOnComplete: true,
  removeOnFail: true,
};

const g = globalThis as unknown as { repoQuestionQueue?: Queue<RepoQuestionJobData> };

export function enqueueRepoQuestion(data: RepoQuestionJobData, timeoutMs = 5_000) {
  g.repoQuestionQueue ??= new Queue<RepoQuestionJobData>(REPO_QUESTION_QUEUE, { connection: createRedis() });
  return withQueueTimeout(g.repoQuestionQueue.add('answer', data, { ...JOB_OPTIONS, jobId: `ask-${data.questionId}` }), timeoutMs);
}
