'use client';

import React, { useCallback, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronDown, ChevronRight, Zap, ArrowRight, LogOut, Check, X } from 'lucide-react';
import { LogoMark } from '../landing/Logo';
import { NAV_GROUPS } from './data';
import { useClickOutside } from './useClickOutside';
import type { SessionUser } from '@/types';

export const initials = (name = '') =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((s) => s[0].toUpperCase()).join('') || 'U';

export const Sidebar = ({ user, open, onClose, onLogout, notify }: { user: SessionUser | null; open: boolean; onClose: () => void; onLogout: () => void; notify: (msg: string) => void }) => {
  const [wsOpen, setWsOpen] = useState(false);
  const wsRef = useRef<HTMLDivElement>(null);
  const closeWs = useCallback(() => setWsOpen(false), []);
  useClickOutside(wsRef, closeWs, wsOpen);

  const name = user?.name || 'Developer';
  const pathname = usePathname();

  return (
    <>
      <div className={`ap-scrim ${open ? 'is-open' : ''}`} onClick={onClose} aria-hidden="true" />
      <aside className={`ap-side ${open ? 'is-open' : ''}`} aria-label="Sidebar">
        <div className="ap-side__top">
          <Link href="/" className="ap-brand"><LogoMark size={30} /> CodeSage</Link>
          <button type="button" className="ap-icon-btn ap-side__close" onClick={onClose} aria-label="Close menu"><X size={18} /></button>
        </div>

        <div className="ap-ws" ref={wsRef}>
          <button type="button" className="ap-ws__btn" aria-expanded={wsOpen} onClick={() => setWsOpen((v) => !v)}>
            <span className="ap-ws__avatar">{initials(name)[0]}</span>
            <span className="ap-ws__text">
              <strong>Personal Workspace</strong>
              <small>Free Plan</small>
            </span>
            <ChevronDown size={16} className={`ap-chev ${wsOpen ? 'is-up' : ''}`} />
          </button>
          {wsOpen && (
            <div className="ap-menu ap-menu--ws">
              <button type="button" className="ap-menu__item" onClick={closeWs}>
                <span className="ap-ws__avatar ap-ws__avatar--sm">{initials(name)[0]}</span>
                Personal Workspace <Check size={14} className="ap-menu__check" />
              </button>
              <button type="button" className="ap-menu__item" onClick={() => { closeWs(); notify('Team workspaces are available on the Pro plan.'); }}>
                + Create team workspace
              </button>
            </div>
          )}
        </div>

        <nav className="ap-nav">
          {NAV_GROUPS.map((g) => (
            <div key={g.title} className="ap-nav__group">
              <p className="ap-nav__title">{g.title}</p>
              {g.items.map(({ label, icon: Icon, to, soon }) => (soon ? (
                <button
                  key={label}
                  type="button"
                  className="ap-nav__item"
                  onClick={() => { notify(`${label} is coming soon.`); onClose(); }}
                >
                  <Icon size={18} strokeWidth={1.7} /> {label}
                </button>
              ) : (
                <Link
                  key={label}
                  href={to ?? '/app'}
                  onClick={onClose}
                  className={`ap-nav__item ${pathname === to && label !== 'AI Playground' && label !== 'Review History' ? 'is-active' : ''}`}
                >
                  <Icon size={18} strokeWidth={1.7} /> {label}
                </Link>
              )))}
            </div>
          ))}
        </nav>

        <div className="ap-side__bottom">
          <div className="ap-upgrade">
            <Zap size={20} className="ap-gold" />
            <p className="ap-upgrade__title">Upgrade to Pro</p>
            <p className="ap-upgrade__desc">Unlock unlimited code reviews &amp; more.</p>
            <Link href="/#pricing" className="ap-btn ap-btn--primary ap-btn--sm">Upgrade Plan <ArrowRight size={15} /></Link>
          </div>

          <div className="ap-user">
            <span className="ap-avatar">{initials(name)}</span>
            <span className="ap-user__text">
              <strong>{name}</strong>
              <small>{user?.email}</small>
            </span>
            <ChevronRight size={16} className="ap-muted" />
          </div>
          <button type="button" className="ap-nav__item ap-logout" onClick={onLogout}>
            <LogOut size={18} strokeWidth={1.7} /> Logout
          </button>
        </div>
      </aside>
    </>
  );
};

export default Sidebar;
