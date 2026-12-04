import { request } from './reviewApi';

export type Strictness = 'relaxed' | 'balanced' | 'strict';
export type FocusArea = 'bug' | 'security' | 'performance' | 'style' | 'readability';

export interface ReviewPreferences {
  strictness: Strictness;
  focusAreas: FocusArea[];
  defaultLanguage: string | null;
  customInstructions: string;
}

export const settingsApi = {
  getReviewPreferences: () => request<{ success: true; preferences: ReviewPreferences; canEdit: boolean }>('/settings/review'),
  saveReviewPreferences: (preferences: ReviewPreferences) =>
    request<{ success: true; preferences: ReviewPreferences }>('/settings/review', { method: 'PUT', body: JSON.stringify(preferences) }),
};
