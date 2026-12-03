'use client';

import React from 'react';
import { Github } from 'lucide-react';
import { Reveal } from './Reveal';

/* Monochrome, simplified wordmarks rendered in the muted text colour. */
const LOGOS = [
  { name: 'Google', mark: <span className="lp-wm lp-wm--google">Google</span> },
  {
    name: 'Microsoft',
    mark: (
      <span className="lp-wm">
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
          <rect width="9" height="9" fill="currentColor" />
          <rect x="11" width="9" height="9" fill="currentColor" />
          <rect y="11" width="9" height="9" fill="currentColor" />
          <rect x="11" y="11" width="9" height="9" fill="currentColor" />
        </svg>
        Microsoft
      </span>
    ),
  },
  {
    name: 'Meta',
    mark: (
      <span className="lp-wm">
        <svg width="28" height="16" viewBox="0 0 28 16" fill="none" aria-hidden="true">
          <path d="M3 13c-1.5-2-1.5-7 .5-9.5S9 2 14 8.5 22.5 15 24.5 12.5s2-6.5.5-9S19 2 14 8.5 6 15 3 13Z" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
        </svg>
        Meta
      </span>
    ),
  },
  { name: 'GitHub', mark: <span className="lp-wm"><Github size={22} /> GitHub</span> },
  {
    name: 'Amazon',
    mark: (
      <span className="lp-wm lp-wm--amazon">
        amazon
        <svg width="54" height="9" viewBox="0 0 54 9" fill="none" aria-hidden="true">
          <path d="M2 2c14 7 34 7 48 0m0 0-5-1m5 1-1 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </span>
    ),
  },
  {
    name: 'Notion',
    mark: (
      <span className="lp-wm">
        <span className="lp-wm__box">N</span>
        Notion
      </span>
    ),
  },
];

export const LogoStrip = () => (
  <section className="lp-logos" aria-label="Trusted by">
    <div className="lp-container">
      <Reveal className="lp-logos__title">
        <span className="lp-line" /> Trusted by innovative teams around the world <span className="lp-line" />
      </Reveal>
      <Reveal className="lp-logos__row" delay={100}>
        {LOGOS.map((l) => (
          <div key={l.name} className="lp-logos__item" title={l.name}>{l.mark}</div>
        ))}
      </Reveal>
    </div>
  </section>
);

export default LogoStrip;
