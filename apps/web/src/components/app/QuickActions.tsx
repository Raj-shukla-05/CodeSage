'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { Zap, BarChart3, Bug, GitPullRequest } from 'lucide-react';

export const QuickActions = ({ notify }: { notify: (msg: string) => void }) => {
  const router = useRouter();
  const actions = [
    { label: 'AI Playground', icon: Zap, run: () => router.push('/app/review') },
    { label: 'View Analytics', icon: BarChart3, run: () => notify('Analytics is coming soon.') },
    { label: 'Browse Issues', icon: Bug, run: () => notify('Issues & Bugs is coming soon.') },
    { label: 'Check PRs', icon: GitPullRequest, run: () => notify('Pull request reviews need the GitHub integration.') },
  ];
  return (
    <section className="ap-card ap-quick">
      <h2>Quick Actions</h2>
      <div className="ap-quick__grid">
        {actions.map(({ label, icon: Icon, run }) => (
          <button key={label} type="button" className="ap-quick__btn" onClick={run}>
            <Icon size={22} strokeWidth={1.5} className="ap-gold" /> {label}
          </button>
        ))}
      </div>
    </section>
  );
};

export default QuickActions;
