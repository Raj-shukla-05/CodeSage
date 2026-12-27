'use client';

import React, { useEffect, useState } from 'react';
import { Code2, Bug, ShieldAlert, Clock3, Coins } from 'lucide-react';
import AppShell from '../layouts/AppShell';
import { WelcomeSection } from '../components/app/WelcomeSection';
import { StatCard, type StatCardProps } from '../components/app/StatCard';
import { RecentReviews } from '../components/app/RecentReviews';
import { ActivityPanel } from '../components/app/ActivityPanel';
import { ReviewBanner } from '../components/app/ReviewBanner';
import { QuickActions } from '../components/app/QuickActions';
import { overviewApi, type RecentReview, type WorkspaceCosts, type WorkspaceStats } from '@/api/reviewApi';
import { formatCost } from '@/lib/aiCost';
import { feedbackLabel, formatDuration } from '@/lib/statsMath';

function cards(s: WorkspaceStats, costs: WorkspaceCosts | null): StatCardProps[] {
  const period = `${s.windowDays} days`;
  return [
    { label: 'Total Reviews', value: String(s.current.reviews), change: s.change.reviews, better: 'up', icon: Code2, points: s.daily.map((d) => d.reviews), periodLabel: period },
    { label: 'Issues Detected', value: String(s.current.issues), change: s.change.issues, better: 'neither', icon: Bug, points: s.daily.map((d) => d.issues), periodLabel: period },
    { label: 'Critical & High', value: String(s.current.serious), change: s.change.serious, better: 'down', icon: ShieldAlert, points: s.daily.map((d) => d.serious), periodLabel: period },
    { label: 'Avg Review Time', value: formatDuration(s.current.avgMs), change: s.change.avgMs, better: 'down', icon: Clock3, points: s.daily.map((d) => d.avgMs), periodLabel: period },
    // Owners and admins only
    ...(costs ? [{ label: 'AI Cost', value: formatCost(costs), change: costs.change, better: 'neither' as const, icon: Coins, points: costs.daily, periodLabel: period }] : []),
  ];
}

export const Overview = () => {
  const [stats, setStats] = useState<WorkspaceStats | null>(null);
  const [costs, setCosts] = useState<WorkspaceCosts | null>(null);
  const [feedback, setFeedback] = useState('');
  const [recent, setRecent] = useState<RecentReview[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    overviewApi
      .getStats()
      .then((d) => { setStats(d.stats); setCosts(d.costs); setFeedback(feedbackLabel(d.feedback)); setRecent(d.recent); })
      .catch(() => { setFailed(true); setRecent([]); });
  }, []);

  return (
    <AppShell page="Overview" searchable>
      {({ search, notify, user }) => (
        <>
          <WelcomeSection name={(user?.name || 'there').split(' ')[0]} />
          {failed && <p className="ap-muted ap-stats__note">Couldn’t load your stats. Refresh to try again.</p>}
          <div className={`ap-stats ${costs ? 'ap-stats--five' : ''}`}>
            {stats
              ? cards(stats, costs).map((c) => <StatCard key={c.label} {...c} />)
              : Array.from({ length: 4 }, (_, i) => <div key={i} className="ap-card ap-stat ap-stat--loading" aria-hidden="true" />)}
          </div>
          {stats && <p className="ap-stats__note ap-muted">Last {stats.windowDays} days in this workspace · {stats.totalReviewsAllTime} review{stats.totalReviewsAllTime === 1 ? '' : 's'} all time{feedback && ` · ${feedback}`}</p>}
          <div className="ap-grid">
            <RecentReviews reviews={recent} query={search} />
            <ActivityPanel />
            <ReviewBanner />
            <QuickActions notify={notify} />
          </div>
        </>
      )}
    </AppShell>
  );
};

export default Overview;
