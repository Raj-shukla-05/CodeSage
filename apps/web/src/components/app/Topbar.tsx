'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronRight, Search, Bell, CircleHelp, Menu, LogOut, Home, BookOpen, Mail } from 'lucide-react';
import { notificationsApi, type AppNotification, type NotificationType } from '@/api/notificationsApi';
import { timeAgo } from '@/lib/statsMath';
import { initials } from './Sidebar';
import { useClickOutside } from './useClickOutside';
import type { SessionUser } from '@/types';

const DOT: Record<NotificationType, string> = {
  review_done: 'success',
  review_critical: 'critical',
  review_failed: 'critical',
  invited: 'info',
  member_joined: 'info',
  role_changed: 'suggestion',
};

export const Topbar = ({ user, page, search, onSearch, onMenu, onLogout }: { user: SessionUser | null; page: string; search: string; onSearch: ((value: string) => void) | null; onMenu: () => void; onLogout: () => void }) => {
  const [menu, setMenu] = useState<'notif' | 'help' | 'profile' | null>(null);
  // The user's inbox: loaded once, then new items arrive live over SSE.
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    notificationsApi.list(15).then((d) => { setItems(d.items); setUnread(d.unread); }).catch(() => {});
    const es = new EventSource('/api/notifications/stream');
    es.onmessage = (e) => {
      try {
        const n = JSON.parse(e.data) as AppNotification;
        setItems((cur) => [n, ...cur.filter((x) => x.id !== n.id)].slice(0, 15));
        setUnread((u) => u + 1);
      } catch {
        /* ignore */
      }
    };
    return () => es.close();
  }, []);
  const markAllRead = () => {
    const now = new Date().toISOString();
    setItems((cur) => cur.map((n) => (n.readAt ? n : { ...n, readAt: now })));
    setUnread(0);
    notificationsApi.markRead().then((d) => setUnread(d.unread)).catch(() => {});
  };
  const open = (n: AppNotification) => {
    close();
    if (n.readAt) return;
    setItems((cur) => cur.map((x) => (x.id === n.id ? { ...x, readAt: new Date().toISOString() } : x)));
    setUnread((u) => Math.max(0, u - 1));
    notificationsApi.markRead([n.id]).catch(() => {});
  };
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const close = useCallback(() => setMenu(null), []);
  useClickOutside(wrapRef, close, !!menu);

  // Ctrl/Cmd + K focuses search
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const toggle = (m: 'notif' | 'help' | 'profile') => setMenu((cur) => (cur === m ? null : m));

  return (
    <header className="ap-top">
      <button type="button" className="ap-icon-btn ap-top__menu" onClick={onMenu} aria-label="Open menu"><Menu size={20} /></button>
      <nav className="ap-crumbs" aria-label="Breadcrumb">
        <span>Workspace</span>
        <ChevronRight size={15} />
        <strong>{page}</strong>
      </nav>

      <div className="ap-top__right" ref={wrapRef}>
        {onSearch && (
          <label className="ap-search ap-search--top">
            <Search size={18} />
            <input
              ref={inputRef}
              type="search"
              placeholder="Search reviews by language or teammate…"
              value={search}
              onChange={(e) => onSearch(e.target.value)}
            />
            <kbd>⌘</kbd><kbd>K</kbd>
          </label>
        )}

        <div className="ap-pop">
          <button type="button" className="ap-icon-btn" aria-label="Notifications" aria-expanded={menu === 'notif'} onClick={() => toggle('notif')}>
            <Bell size={20} strokeWidth={1.7} />
            {unread > 0 && <span className="ap-badge-dot">{unread > 99 ? '99+' : unread}</span>}
          </button>
          {menu === 'notif' && (
            <div className="ap-menu ap-menu--right ap-menu--wide">
              <div className="ap-menu__head">
                <strong>Notifications</strong>
                {unread > 0 && <button type="button" className="ap-link" onClick={markAllRead}>Mark all read</button>}
              </div>
              {items.length === 0 && <p className="ap-notif ap-muted">No notifications yet.</p>}
              {items.map((n) => (
                <Link key={n.id} href={n.link ?? '/app'} onClick={() => open(n)} className={`ap-notif ${n.readAt ? '' : 'is-unread'}`}>
                  <span className={`ap-tl-dot ap-tl-dot--${DOT[n.type]}`} />
                  <span>
                    <strong>{n.title}</strong>
                    <small>{n.body ? `${n.body} · ` : ''}{timeAgo(n.createdAt)}</small>
                  </span>
                </Link>
              ))}
              <Link href="/app/settings?tab=notifications" className="ap-menu__item ap-notif__foot" onClick={close}>Email settings</Link>
            </div>
          )}
        </div>

        <div className="ap-pop">
          <button type="button" className="ap-icon-btn" aria-label="Help" aria-expanded={menu === 'help'} onClick={() => toggle('help')}>
            <CircleHelp size={20} strokeWidth={1.7} />
          </button>
          {menu === 'help' && (
            <div className="ap-menu ap-menu--right">
              <Link href="/#faq" className="ap-menu__item" onClick={close}><BookOpen size={15} /> FAQ &amp; docs</Link>
              <a href="mailto:support@codereview.ai" className="ap-menu__item" onClick={close}><Mail size={15} /> Contact support</a>
            </div>
          )}
        </div>

        <div className="ap-pop">
          <button type="button" className="ap-avatar ap-avatar--btn" aria-label="Account menu" aria-expanded={menu === 'profile'} onClick={() => toggle('profile')}>
            {initials(user?.name)}
          </button>
          {menu === 'profile' && (
            <div className="ap-menu ap-menu--right">
              <div className="ap-menu__profile">
                <strong>{user?.name || 'Developer'}</strong>
                <small>{user?.email}</small>
              </div>
              <Link href="/" className="ap-menu__item" onClick={close}><Home size={15} /> Back to website</Link>
              <button type="button" className="ap-menu__item" onClick={() => { close(); onLogout(); }}><LogOut size={15} /> Log out</button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};

export default Topbar;
