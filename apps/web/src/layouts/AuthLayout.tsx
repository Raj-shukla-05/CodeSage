'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft, Check, Star, CheckCircle2 } from 'lucide-react';
import { LogoMark } from '../components/landing/Logo';
import '../styles/auth.css';
import type { ReactNode } from 'react';

const POINTS = [
  'Instant AI reviews for bugs, security and style',
  'Side-by-side refactored code you can copy',
  'Your full review history, saved securely',
];

export const AuthLayout = ({ children, title, subtitle }: { children: ReactNode; title: string; subtitle?: string }) => (
  <div className="auth">
    <span className="auth__arc" aria-hidden="true" />

    <aside className="auth__brand">
      <div className="auth__brand-top">
        <Link href="/" className="auth__logo">
          <LogoMark size={26} /> CodeSage
        </Link>
        <Link href="/" className="auth__back"><ArrowLeft size={15} /> Back to home</Link>
      </div>

      <div className="auth__pitch">
        <p className="auth__eyebrow">AI-powered code reviews</p>
        <h2>
          Write better code,
          <br />
          <span>ship with confidence.</span>
        </h2>
        <ul>
          {POINTS.map((p) => (
            <li key={p}><span className="auth__check"><Check size={12} strokeWidth={3} /></span>{p}</li>
          ))}
        </ul>

        <div className="auth__preview" aria-hidden="true">
          <div className="auth__preview-head">
            <span className="auth__dots"><i /><i /><i /></span>
            <span className="auth__pill"><CheckCircle2 size={12} /> Review Complete</span>
          </div>
          <div className="auth__preview-body">
            <span className="auth__sev">High</span>
            <p className="auth__preview-title">Potential XSS vulnerability</p>
            <p className="auth__preview-desc">User input is rendered directly without sanitization.</p>
          </div>
        </div>
      </div>

      <div className="auth__proof">
        <span className="auth__stars">{[0, 1, 2, 3, 4].map((i) => <Star key={i} size={14} fill="currentColor" />)}</span>
        Trusted by 500,000+ developers worldwide
      </div>
    </aside>

    <main className="auth__main">
      <Link href="/" className="auth__logo auth__logo--mobile">
        <LogoMark size={24} /> CodeSage
      </Link>
      <div className="auth__card">
        <div className="auth__head">
          <h1>{title}</h1>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {children}
      </div>
    </main>
  </div>
);

export default AuthLayout;
