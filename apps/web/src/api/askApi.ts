import type { IndexInfo, RepoQuestionItem } from '@/lib/askCode';
import { request } from './reviewApi';

export interface AskRepository {
  id: number;
  fullName: string;
  htmlUrl: string;
  index: IndexInfo | null;
}

export const askApi = {
  repositories: () => request<{ success: true; canManage: boolean; repositories: AskRepository[] }>('/ask/repositories'),
  hasNewer: (repositoryId: number) => request<{ success: true; newer: boolean | null }>(`/ask/repositories/${repositoryId}`),
  buildIndex: (repositoryId: number) => request<{ success: true }>(`/ask/repositories/${repositoryId}`, { method: 'POST' }),
  questions: (repositoryId: number) => request<{ success: true; items: RepoQuestionItem[] }>(`/ask?repositoryId=${repositoryId}`),
  ask: (repositoryId: number, question: string) => request<{ success: true; item: RepoQuestionItem }>('/ask', { method: 'POST', body: JSON.stringify({ repositoryId, question }) }),
  question: (id: string) => request<{ success: true; item: RepoQuestionItem }>(`/ask/${encodeURIComponent(id)}`),
};
