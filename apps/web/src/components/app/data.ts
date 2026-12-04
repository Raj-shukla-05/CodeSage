import {
  Home, FolderGit2, GitPullRequest, ScanSearch, Bug, Zap, History, BarChart3,
  Blocks, Settings, Users,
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
      { label: 'Settings', icon: Settings, to: '/app/settings' },
    ],
  },
];
