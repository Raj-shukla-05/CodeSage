'use client';

import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { reviewApi, waitForReview, type ReviewProgress } from '@/api/reviewApi';
import type { HistoryItem, Pagination, Review } from '@/types';

const EMPTY_PAGINATION: Pagination = {
  totalItems: 0,
  totalPages: 0,
  currentPage: 1,
  limit: 7,
  hasNextPage: false,
  hasPrevPage: false,
};

interface ReviewContextValue {
  activeReview: Review | null;
  history: HistoryItem[];
  pagination: Pagination;
  loadingReview: boolean;
  /** Live status of the review being run (null when idle) */
  progress: ReviewProgress | null;
  loadingHistory: boolean;
  error: string | null;
  submitCodeReview: (code: string, language: string) => Promise<Review>;
  fetchHistory: (page?: number, limit?: number) => Promise<void>;
  fetchReviewDetails: (id: string) => Promise<Review>;
  publishReview: (id: string, allowOutdated?: boolean) => Promise<void>;
  removeReview: (id: string) => Promise<void>;
  resetActiveReview: () => void;
}

const ReviewContext = createContext<ReviewContextValue | null>(null);

const messageOf = (err: unknown, fallback: string) => (err instanceof Error && err.message) || fallback;

export function ReviewProvider({ children }: { children: ReactNode }) {
  const [activeReview, setActiveReview] = useState<Review | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [pagination, setPagination] = useState<Pagination>(EMPTY_PAGINATION);
  const [loadingReview, setLoadingReview] = useState(false);
  const [progress, setProgress] = useState<ReviewProgress | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resetActiveReview = useCallback(() => {
    setActiveReview(null);
    setError(null);
  }, []);

  const fetchHistory = useCallback(async (page = 1, limit = 7) => {
    setLoadingHistory(true);
    setError(null);
    try {
      const data = await reviewApi.getHistory(page, limit);
      setHistory(data.items);
      setPagination(data.pagination);
    } catch (err) {
      setError(messageOf(err, 'Couldn’t load your review history.'));
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  const submitCodeReview = async (code: string, language: string) => {
    setLoadingReview(true);
    setError(null);
    setProgress({ status: 'queued', message: 'Sending your code…' });
    try {
      // 1. Queue it (instant), 2. follow live progress, 3. load the finished review.
      const { review: queued } = await reviewApi.submitReview(code, language);
      await waitForReview(queued.id, setProgress);
      const { review } = await reviewApi.getReviewById(queued.id);
      setActiveReview(review);
      void fetchHistory(1);
      return review;
    } catch (err) {
      const msg = messageOf(err, 'Couldn’t review your code. Please try again.');
      setError(msg);
      throw new Error(msg);
    } finally {
      setLoadingReview(false);
      setProgress(null);
    }
  };

  const fetchReviewDetails = useCallback(async (id: string) => {
    setLoadingReview(true);
    setError(null);
    try {
      const { review } = await reviewApi.getReviewById(id);
      setActiveReview(review);
      return review;
    } catch (err) {
      const msg = messageOf(err, 'Couldn’t load that review.');
      setError(msg);
      throw new Error(msg);
    } finally {
      setLoadingReview(false);
    }
  }, []);

  const publishReview = async (id: string, allowOutdated = false) => {
    const { review } = await reviewApi.publishReview(id, allowOutdated);
    // The user may have opened another review while this one was being posted.
    setActiveReview((current) => (current?.id === id ? review : current));
  };

  const removeReview = async (id: string) => {
    setError(null);
    try {
      await reviewApi.deleteReview(id);
      setHistory((prev) => prev.filter((item) => item.id !== id));
      if (activeReview?.id === id) setActiveReview(null);
      void fetchHistory(pagination.currentPage);
    } catch (err) {
      const msg = messageOf(err, 'Couldn’t delete the review.');
      setError(msg);
      throw new Error(msg);
    }
  };

  return (
    <ReviewContext.Provider
      value={{
        activeReview,
        history,
        pagination,
        loadingReview,
        progress,
        loadingHistory,
        error,
        submitCodeReview,
        fetchHistory,
        fetchReviewDetails,
        publishReview,
        removeReview,
        resetActiveReview,
      }}
    >
      {children}
    </ReviewContext.Provider>
  );
}

export function useReview(): ReviewContextValue {
  const ctx = useContext(ReviewContext);
  if (!ctx) throw new Error('useReview must be used within a ReviewProvider');
  return ctx;
}
