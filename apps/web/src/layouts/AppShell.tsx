'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Info, X } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { Sidebar } from '../components/app/Sidebar';
import { Topbar } from '../components/app/Topbar';
import { VerifyEmailBanner } from '../components/app/VerifyEmailBanner';
import '../styles/app.css';
import type { SessionUser } from '@/types';
import type { ReactNode } from 'react';

/**
 * Authenticated app frame: sidebar + topbar + workspace.
 * `children` may be a function receiving { search, notify }.
 */
export const AppShell = ({ page, searchable = false, children }: { page: string; searchable?: boolean; children: ReactNode | ((ctx: { search: string; notify: (msg: string) => void; user: SessionUser | null }) => ReactNode) }) => {
  const { user, logout } = useAuth();
  const router = useRouter();
  const [drawer, setDrawer] = useState(false);
  const [search, setSearch] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const notify = useCallback((msg: string) => {
    clearTimeout(timer.current);
    setToast(msg);
    timer.current = setTimeout(() => setToast(null), 3500);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);

  // Landing here from the verification email.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('verified')) notify('Email verified. You can run reviews now.');
  }, [notify]);

  const handleLogout = async () => {
    await logout();
    router.push('/login');
  };

  return (
    <div className="ap">
      <Sidebar user={user} open={drawer} onClose={() => setDrawer(false)} onLogout={handleLogout} notify={notify} />
      <div className="ap-main">
        <div className="ap-bg" aria-hidden="true">
          <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice">
            <path d="M560 -40 C 760 140, 1020 120, 1480 -20" />
            <path d="M700 260 C 900 120, 1150 60, 1480 40" />
          </svg>
        </div>
        <Topbar
          user={user}
          page={page}
          search={search}
          onSearch={searchable ? setSearch : null}
          onMenu={() => setDrawer(true)}
          onLogout={handleLogout}
        />
        <main className="ap-content">
          <VerifyEmailBanner user={user} />
          {typeof children === 'function' ? children({ search, notify, user }) : children}
        </main>
      </div>

      <div className={`ap-toast ${toast ? 'is-shown' : ''}`} role="status" aria-live="polite">
        {toast && (
          <>
            <Info size={17} className="ap-gold" />
            <span>{toast}</span>
            <button type="button" className="ap-icon-btn ap-icon-btn--sm" onClick={() => setToast(null)} aria-label="Dismiss"><X size={15} /></button>
          </>
        )}
      </div>
    </div>
  );
};

export default AppShell;
