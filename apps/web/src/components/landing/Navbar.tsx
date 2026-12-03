'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, ArrowRight, Menu, X } from 'lucide-react';
import { Logo } from './Logo';
import { NAV_LINKS } from './data';

export const Navbar = () => {
  const [open, setOpen] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    const onClick = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) setOpen(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setOpen(null); setMobileOpen(false); }
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const close = () => { setOpen(null); setMobileOpen(false); };

  return (
    <header className={`lp-nav ${scrolled ? 'is-scrolled' : ''}`} ref={navRef}>
      <div className="lp-container lp-nav__inner">
        <Logo />

        <nav className={`lp-nav__links ${mobileOpen ? 'is-open' : ''}`} aria-label="Primary">
          {NAV_LINKS.map((group) => (
            <div
              key={group.label}
              className={`lp-dropdown ${open === group.label ? 'is-open' : ''}`}
              onMouseEnter={() => window.matchMedia('(hover: hover)').matches && setOpen(group.label)}
              onMouseLeave={() => window.matchMedia('(hover: hover)').matches && setOpen(null)}
            >
              <button
                type="button"
                className="lp-nav__link"
                aria-expanded={open === group.label}
                onClick={() => setOpen(open === group.label ? null : group.label)}
              >
                {group.label} <ChevronDown size={14} />
              </button>
              <div className="lp-dropdown__menu" role="menu">
                {group.items.map((item) => (
                  <a key={item.title} href={item.href} className="lp-dropdown__item" role="menuitem" onClick={close}>
                    <span className="lp-dropdown__title">{item.title}</span>
                    <span className="lp-dropdown__desc">{item.desc}</span>
                  </a>
                ))}
              </div>
            </div>
          ))}
          <a href="#pricing" className="lp-nav__link" onClick={close}>Pricing</a>
          <div className="lp-nav__mobile-actions">
            <Link href="/login" className="lp-btn lp-btn--ghost" onClick={close}>Sign in</Link>
            <Link href="/register" className="lp-btn lp-btn--primary" onClick={close}>
              Get Started Free <ArrowRight size={16} />
            </Link>
          </div>
        </nav>

        <div className="lp-nav__actions">
          <Link href="/login" className="lp-nav__signin">Sign in</Link>
          <Link href="/register" className="lp-btn lp-btn--primary lp-btn--sm">
            Get Started Free <ArrowRight size={15} />
          </Link>
        </div>

        <button
          type="button"
          className="lp-nav__toggle"
          aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={mobileOpen}
          onClick={() => setMobileOpen((v) => !v)}
        >
          {mobileOpen ? <X size={22} /> : <Menu size={22} />}
        </button>
      </div>
    </header>
  );
};

export default Navbar;
