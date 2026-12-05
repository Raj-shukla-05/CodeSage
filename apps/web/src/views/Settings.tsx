'use client';

import { useEffect, useState } from 'react';
import { User, Building2, SlidersHorizontal, Bell } from 'lucide-react';
import AppShell from '../layouts/AppShell';
import { ProfileTab } from '../components/settings/ProfileTab';
import { WorkspaceTab } from '../components/settings/WorkspaceTab';
import { ReviewPreferencesTab } from '../components/settings/ReviewPreferencesTab';
import { NotificationsTab } from '../components/settings/NotificationsTab';

const TABS = [
  { id: 'profile', label: 'Profile', icon: User },
  { id: 'workspace', label: 'Workspace', icon: Building2 },
  { id: 'review', label: 'Review preferences', icon: SlidersHorizontal },
  { id: 'notifications', label: 'Notifications', icon: Bell },
] as const;
type TabId = (typeof TABS)[number]['id'];

export const Settings = () => {
  const [tab, setTab] = useState<TabId>('profile');

  // ?tab=… deep links (e.g. back from GitHub linking).
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('tab');
    if (TABS.some((x) => x.id === t)) setTab(t as TabId);
  }, []);

  const select = (id: TabId) => {
    setTab(id);
    const url = new URL(window.location.href);
    url.search = `?tab=${id}`;
    window.history.replaceState(null, '', url);
  };

  return (
    <AppShell page="Settings">
      {({ user, notify }) => (
        <div className="ap-settings">
          <div className="ap-welcome"><h1>Settings</h1><p>Your account, this workspace, and how reviews behave.</p></div>
          <div className="ap-tabs" role="tablist">
            {TABS.map(({ id, label, icon: Icon }) => (
              <button key={id} type="button" role="tab" aria-selected={tab === id} className={`ap-tab ${tab === id ? 'is-active' : ''}`} onClick={() => select(id)}>
                <Icon size={16} /> {label}
              </button>
            ))}
          </div>
          {tab === 'profile' && <ProfileTab user={user} notify={notify} />}
          {tab === 'workspace' && <WorkspaceTab user={user} notify={notify} />}
          {tab === 'review' && <ReviewPreferencesTab notify={notify} />}
          {tab === 'notifications' && <NotificationsTab notify={notify} />}
        </div>
      )}
    </AppShell>
  );
};

export default Settings;
