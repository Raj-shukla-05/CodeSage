import type { HistoryItem, Pagination, Review, ReviewStatus } from '@/types';

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    ...init,
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...init?.headers },
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.success) {
    throw new ApiError(data?.error ?? `Request failed (${res.status}).`, res.status);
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
