export type Theme = 'light' | 'dark';

export interface Preferences {
  theme: Theme;
  itemsPerPage: number;
}

export const DEFAULTS: Preferences = { theme: 'light', itemsPerPage: 20 };
