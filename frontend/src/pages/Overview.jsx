import React, { useEffect } from 'react';
import AppShell from '../layouts/AppShell';
import { WelcomeSection } from '../components/app/WelcomeSection';
import { StatCard } from '../components/app/StatCard';
import { RepositoryTable } from '../components/app/RepositoryTable';
import { ActivityPanel } from '../components/app/ActivityPanel';
import { ReviewBanner } from '../components/app/ReviewBanner';
import { QuickActions } from '../components/app/QuickActions';
import { STATS } from '../components/app/data';

export const Overview = () => {
  useEffect(() => { document.title = 'Overview · CodeReviewAI'; }, []);

  return (
    <AppShell page="Overview" searchable>
      {({ search, notify, user }) => (
        <>
          <WelcomeSection name={(user?.name || 'there').split(' ')[0]} />
          <div className="ap-stats">
            {STATS.map((s) => <StatCard key={s.label} {...s} />)}
          </div>
          <div className="ap-grid">
            <RepositoryTable query={search} notify={notify} />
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
