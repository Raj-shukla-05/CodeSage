import { Queue, type JobsOptions } from 'bullmq';
import type { Redis } from 'ioredis';
import { createRedis } from './connection';

export const REVIEW_QUEUE = 'reviews';

export interface ReviewJobData {
  reviewId: string;
}

/** Retries with growing waits (5s, 20s) — mostly for AI provider overloads. */
export const REVIEW_JOB_OPTIONS: JobsOptions = {
  attempts: 3,
  backoff: { type: 'exponential', delay: 5_000 },
  removeOnComplete: { age: 60 * 60 * 24 }, // keep 1 day of finished jobs
  removeOnFail: { age: 60 * 60 * 24 * 7 }, // keep failures a week for debugging
};

// One queue client per process, kept across Next.js hot reloads.
const g = globalThis as unknown as { reviewQueue?: Queue<ReviewJobData>; reviewPublisher?: Redis };

export function getReviewQueue(): Queue<ReviewJobData> {
  g.reviewQueue ??= new Queue<ReviewJobData>(REVIEW_QUEUE, { connection: createRedis() });
  return g.reviewQueue;
}

/**
 * Adds a review job. The job id is the review id, so adding twice is a no-op.
 * Gives up after `timeoutMs` so a request never hangs while Redis is down.
 */
export async function enqueueReview(reviewId: string, timeoutMs = 5_000) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Queue unavailable: no response from Redis in ${timeoutMs}ms`)), timeoutMs);
  });
  try {
    return await Promise.race([getReviewQueue().add('review', { reviewId }, { ...REVIEW_JOB_OPTIONS, jobId: reviewId }), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

// ---------- Live progress (Redis pub/sub) ----------

export type ReviewStatus = 'queued' | 'running' | 'done' | 'failed';

export interface ReviewEvent {
  status: ReviewStatus;
  /** Short line for the UI, e.g. "Analyzing your code…" */
  message?: string;
  /** Set when a failed attempt will be retried */
  retryInMs?: number;
}

export const reviewChannel = (reviewId: string) => `review-events:${reviewId}`;

export async function publishReviewEvent(reviewId: string, event: ReviewEvent, publisher?: Redis) {
  const client = publisher ?? (g.reviewPublisher ??= createRedis());
  await client.publish(reviewChannel(reviewId), JSON.stringify(event));
}

/**
 * Listens for progress on one review. Opens a dedicated connection (Redis
 * subscribers can't run other commands); call the returned function to close it.
 */
export async function subscribeReviewEvents(reviewId: string, onEvent: (e: ReviewEvent) => void) {
  const sub = createRedis({ maxRetriesPerRequest: 1 });
  sub.on('message', (_channel, raw) => {
    try {
      onEvent(JSON.parse(raw) as ReviewEvent);
    } catch {
      /* ignore malformed messages */
    }
  });
  await sub.subscribe(reviewChannel(reviewId));
  return async () => {
    sub.removeAllListeners('message');
    await sub.quit().catch(() => sub.disconnect());
  };
}

export const isFinal = (s: ReviewStatus) => s === 'done' || s === 'failed';

// ---------- Notifications (Redis pub/sub, one channel per user) ----------

export const notificationChannel = (userId: string) => `notifications:${userId}`;

/** Listens for new notifications for one user. Returns a function that closes the connection. */
export async function subscribeNotifications(userId: string, onMessage: (raw: string) => void) {
  const sub = createRedis({ maxRetriesPerRequest: 1 });
  sub.on('message', (_channel, raw) => onMessage(raw));
  await sub.subscribe(notificationChannel(userId));
  return async () => {
    sub.removeAllListeners('message');
    await sub.quit().catch(() => sub.disconnect());
  };
}
