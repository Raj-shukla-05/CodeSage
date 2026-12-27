import type { CommentFeedback } from '@/lib/statsMath';
import type { HistoryItem, Pagination, PullRequestInfo, Review, ReviewStatus } from '@/types';

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
    this.name = 'ApiError';
  }
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    ...init,
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...init?.headers },
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.success) {
    throw new ApiError(data?.error ?? `Request failed (${res.status}).`, res.status, data?.code);
  }
  return data as T;
}

export const reviewApi = {
  submitReview: (code: string, language: string) =>
    request<{ success: true; review: { id: string; status: ReviewStatus } }>('/review', {
      method: 'POST',
      body: JSON.stringify({ code, language }),
    }),
  getHistory: (page = 1, limit = 10) =>
    request<{ success: true; items: HistoryItem[]; pagination: Pagination }>(`/reviews?page=${page}&limit=${limit}`),
  getReviewById: (id: string) => request<{ success: true; review: Review }>(`/reviews/${encodeURIComponent(id)}`),
  /** Posts a previewed review on GitHub. Fails with code "outdated" if the PR has newer commits, unless allowed. */
  publishReview: (id: string, allowOutdated = false) =>
    request<{ success: true; review: Review }>(`/reviews/${encodeURIComponent(id)}/publish`, { method: 'POST', body: JSON.stringify({ allowOutdated }) }),
  deleteReview: (id: string) => request<{ success: true }>(`/reviews/${encodeURIComponent(id)}`, { method: 'DELETE' }),
};

export interface ReviewProgress {
  status: ReviewStatus;
  message?: string;
}

/**
 * Follows a review's live progress (Server-Sent Events) until it finishes.
 * Resolves when done, rejects with the reason when it fails. EventSource
 * reconnects by itself if the connection drops.
 */
export function waitForReview(id: string, onProgress: (p: ReviewProgress) => void, timeoutMs = 6 * 60_000): Promise<void> {
  return new Promise((resolve, reject) => {
    const source = new EventSource(`/api/reviews/${encodeURIComponent(id)}/events`);
    const stop = () => {
      clearTimeout(timer);
      source.close();
    };
    const timer = setTimeout(() => {
      stop();
      reject(new Error('The review is taking longer than expected. It will appear in your history when it finishes.'));
    }, timeoutMs);

    source.onmessage = (msg) => {
      let p: ReviewProgress;
      try {
        p = JSON.parse(msg.data);
      } catch {
        return;
      }
      onProgress(p);
      if (p.status === 'done') {
        stop();
        resolve();
      } else if (p.status === 'failed') {
        stop();
        reject(new Error(p.message || 'The review failed. Please try again.'));
      }
    };
  });
}

// ---------- Overview ----------

export interface PeriodTotals { reviews: number; issues: number; serious: number; avgMs: number }
export interface WorkspaceStats {
  windowDays: number;
  totalReviewsAllTime: number;
  current: PeriodTotals;
  previous: PeriodTotals;
  change: Record<keyof PeriodTotals, number | null>;
  daily: ({ day: string } & PeriodTotals)[];
}
/** AI spending; change is % against the previous period. */
export interface WorkspaceCosts { costUsd: number; unknownCalls: number; change: number | null; daily: number[] }
export interface RecentReview extends PullRequestInfo {
  id: string; language: string; issues: number; serious: number; critical: number;
  durationMs: number; author: string; createdAt: string;
}
export interface ActivityItem {
  id: string; kind: 'critical' | 'success' | 'suggestion' | 'info';
  title: string; detail: string; badge: string; at: string; reviewId: string;
}

export const overviewApi = {
  getStats: () => request<{ success: true; stats: WorkspaceStats; recent: RecentReview[]; costs: WorkspaceCosts | null; feedback: CommentFeedback }>('/stats'),
  getActivity: (limit = 10) => request<{ success: true; items: ActivityItem[] }>(`/activity?limit=${limit}`),
};
