'use client';

import React from 'react';

export const LogoMark = ({ size = 28 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
    <rect x="4.5" y="4.5" width="23" height="23" rx="5" transform="rotate(45 16 16)" stroke="currentColor" strokeWidth="2.4" />
    <path d="M13 12.5 9.5 16l3.5 3.5M19 12.5l3.5 3.5-3.5 3.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const Logo = () => (
  <a href="#top" className="lp-logo" aria-label="CodeSage home">
    <LogoMark />
    <span>CodeSage</span>
  </a>
);

export default Logo;
