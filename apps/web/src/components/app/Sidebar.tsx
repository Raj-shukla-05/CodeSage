'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronRight, Zap, ArrowRight, LogOut, X } from 'lucide-react';
import { LogoMark } from '../landing/Logo';
import { NAV_GROUPS } from './data';
import { WorkspaceSwitcher } from './WorkspaceSwitcher';
import type { SessionUser } from '@/types';

export const initials = (name = '') =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((s) => s[0].toUpperCase()).join('') || 'U';

export const Sidebar = ({ user, open, onClose, onLogout, notify }: { user: SessionUser | null; open: boolean; onClose: () => void; onLogout: () => void; notify: (msg: string) => void }) => {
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

        <WorkspaceSwitcher notify={notify} />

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
