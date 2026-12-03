import type { HistoryItem, Pagination, Review } from '@/types';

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
    request<{ success: true; cached: boolean; review: Review }>('/review', {
      method: 'POST',
      body: JSON.stringify({ code, language }),
    }),
  getHistory: (page = 1, limit = 10) =>
    request<{ success: true; items: HistoryItem[]; pagination: Pagination }>(`/reviews?page=${page}&limit=${limit}`),
  getReviewById: (id: string) => request<{ success: true; review: Review }>(`/reviews/${encodeURIComponent(id)}`),
  deleteReview: (id: string) => request<{ success: true }>(`/reviews/${encodeURIComponent(id)}`, { method: 'DELETE' }),
};
