import {
  Home, FolderGit2, GitPullRequest, ScanSearch, Bug, Zap, History, BarChart3,
  Blocks, Settings, Users, Code2, ShieldCheck, Clock3,
} from 'lucide-react';

/* `to` = real route; `soon` = not built yet (shows a notice instead of a blank page). */
export const NAV_GROUPS = [
  {
    title: 'Workspace',
    items: [
      { label: 'Overview', icon: Home, to: '/app' },
      { label: 'Repositories', icon: FolderGit2, soon: true },
      { label: 'Pull Requests', icon: GitPullRequest, soon: true },
      { label: 'Code Reviews', icon: ScanSearch, to: '/app/review' },
      { label: 'Issues & Bugs', icon: Bug, soon: true },
    ],
  },
  {
    title: 'Tools',
    items: [
      { label: 'AI Playground', icon: Zap, to: '/app/review' },
      { label: 'Review History', icon: History, to: '/app/review' },
      { label: 'Analytics', icon: BarChart3, soon: true },
    ],
  },
  {
    title: 'Preferences',
    items: [
      { label: 'Members', icon: Users, to: '/app/members' },
      { label: 'Integrations', icon: Blocks, soon: true },
      { label: 'Settings', icon: Settings, soon: true },
    ],
  },
];

export const STATS = [
  { label: 'Total Reviews', value: '128', change: 12.8, good: true, icon: Code2, points: [3, 4, 3.5, 5, 4.6, 6, 5.4, 7, 8.4] },
  { label: 'Issues Detected', value: '342', change: 8.4, good: true, icon: Bug, points: [3, 3.6, 5, 4.4, 5.6, 5, 6.4, 6, 7.6] },
  { label: 'Bugs Prevented', value: '86', change: 16.2, good: true, icon: ShieldCheck, points: [2.6, 3.4, 4.8, 4, 5.4, 6.2, 5.6, 7, 7.8] },
  { label: 'Average Review Time', value: '24s', change: -18.5, good: true, icon: Clock3, points: [3, 3.2, 4.4, 4, 5.2, 5, 6.6, 7.2, 8.6] },
];

export const REPOS: Repo[] = [
  { name: 'frontend-dashboard', owner: 'raj-shukla-05', language: 'TypeScript', reviewed: '2h ago', prs: 3, status: 'healthy' },
  { name: 'ecommerce-api', owner: 'raj-shukla-05', language: 'JavaScript', reviewed: '4h ago', prs: 1, status: 'issues' },
  { name: 'portfolio-website', owner: 'raj-shukla-05', language: 'JavaScript', reviewed: '1d ago', prs: 0, status: 'healthy' },
  { name: 'productivity-hub', owner: 'raj-shukla-05', language: 'TypeScript', reviewed: '1d ago', prs: 2, status: 'healthy' },
];

export const LANG_COLORS: Record<string, string> = { TypeScript: '#5b8fd6', JavaScript: '#e7c34a' };

export type ActivityKind = 'critical' | 'success' | 'suggestion' | 'info';
export interface Activity { kind: ActivityKind; title: string; repo: string; time: string; badge: string; prep?: string }
export interface Repo { name: string; owner: string; language: string; reviewed: string; prs: number; status: 'healthy' | 'issues' }

export const ACTIVITY: Activity[] = [
  { kind: 'critical', title: 'Security vulnerability detected', repo: 'ecommerce-api', time: '12 minutes ago', badge: 'Critical' },
  { kind: 'success', title: 'Code review completed', repo: 'frontend-dashboard', time: '38 minutes ago', badge: 'Success', prep: 'for' },
  { kind: 'suggestion', title: 'Performance optimization suggested', repo: 'productivity-hub', time: '1 hour ago', badge: 'Suggestion' },
  { kind: 'info', title: 'New pull request created', repo: 'portfolio-website', time: '2 hours ago', badge: 'PR #42' },
  { kind: 'success', title: 'Code review completed', repo: 'productivity-hub', time: '5 hours ago', badge: 'Success', prep: 'for' },
  { kind: 'suggestion', title: 'Refactor suggested for auth flow', repo: 'ecommerce-api', time: 'Yesterday', badge: 'Suggestion' },
];
