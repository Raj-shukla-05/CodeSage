export type Severity = 'critical' | 'high' | 'medium' | 'low';
export type IssueType = 'bug' | 'security' | 'performance' | 'style' | 'readability' | 'maintainability';

export interface Issue {
  type: IssueType;
  severity: Severity;
  line: number | null;
  /** Pull request reviews only */
  path?: string;
  description: string;
  recommendation: string;
}

/** Set when the review came from a GitHub pull request, null for pasted code. */
export interface PullRequestInfo {
  repoFullName: string | null;
  prNumber: number | null;
  prTitle: string | null;
}

import type { AiUsage } from './lib/aiCost';

export type ReviewStatus = 'queued' | 'running' | 'done' | 'failed';

export interface Review extends PullRequestInfo {
  id: string;
  _id: string;
  status: ReviewStatus;
  error?: string | null;
  language: string;
  originalCode: string;
  improvedCode: string;
  explanation: string;
  detectedIssues: Issue[];
  suggestions: string[];
  /** Pull request reviews: what was and wasn't looked at */
  notes: string[];
  provider: string;
  model: string;
  source: 'paste' | 'github_pr';
  headSha: string | null;
  /** Repeated reviews: the commit reviewed before this one */
  comparedToSha: string | null;
  githubUrl: string | null;
  /** Null unless the review was held as a preview */
  publishState: 'preview' | 'publishing' | 'published' | null;
  /** Owners and admins of the review's workspace */
  canPublish: boolean;
  durationMs: number;
  /** AI tokens and cost. Null for members, and for reviews without recorded calls. */
  usage: AiUsage | null;
  createdAt: string;
}

export interface HistoryItem extends PullRequestInfo {
  id: string;
  _id: string;
  language: string;
  explanation: string;
  detectedIssues: Issue[];
  createdAt: string;
}

export interface Pagination {
  totalItems: number;
  totalPages: number;
  currentPage: number;
  limit: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  image?: string | null;
}

export type ToastType = 'info' | 'success' | 'error' | 'warning';
