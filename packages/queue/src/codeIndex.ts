import { Queue, type JobsOptions } from 'bullmq';
import { createRedis } from './connection';
import { withQueueTimeout } from './timeout';

export const CODE_INDEX_QUEUE = 'code-index';

/** Build or update the searchable copy of one repository. */
export interface CodeIndexJobData {
  repositoryId: number;
}

const JOB_OPTIONS: JobsOptions = {
  attempts: 3,
  backoff: { type: 'exponential', delay: 10_000 },
  // The job id is the repository: a finished job must not block the next update.
  removeOnComplete: true,
  removeOnFail: true,
};

const g = globalThis as unknown as { codeIndexQueue?: Queue<CodeIndexJobData> };

/** Does nothing while the same repository is already waiting or being indexed. */
export function enqueueCodeIndex(data: CodeIndexJobData, timeoutMs = 5_000) {
  g.codeIndexQueue ??= new Queue<CodeIndexJobData>(CODE_INDEX_QUEUE, { connection: createRedis() });
  return withQueueTimeout(g.codeIndexQueue.add('index', data, { ...JOB_OPTIONS, jobId: `index-${data.repositoryId}` }), timeoutMs);
}
