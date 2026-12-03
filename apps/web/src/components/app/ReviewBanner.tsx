'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight, Sparkles } from 'lucide-react';

const LINES = [
  [['k', 'const '], ['v', 'review '], ['o', '= '], ['k', 'await '], ['f', 'analyzeCode'], ['v', '(']],
  [['v', '  code, {']],
  [['p', '    type'], ['v', ': '], ['s', "'security'"]],
  [['v', '  }']],
  [['v', ');']],
];

export const ReviewBanner = () => (
  <section className="ap-card ap-banner">
    <svg className="ap-banner__curves" viewBox="0 0 900 220" preserveAspectRatio="none" aria-hidden="true">
      <path d="M380 230 C 520 120, 700 40, 920 10" />
      <path d="M460 230 C 600 150, 760 90, 920 70" />
    </svg>

    <div className="ap-banner__editor" aria-hidden="true">
      <span className="ap-dots"><i /><i /><i /></span>
      <pre>
        {LINES.map((l, i) => (
          <div key={i}>
            <span className="ap-ln">{i + 1}</span>
            {l.map(([k, t], j) => <span key={j} className={`tk-${k}`}>{t}</span>)}
          </div>
        ))}
      </pre>
      <span className="ap-ai-pill"><Sparkles size={13} /> AI Powered</span>
    </div>

    <div className="ap-banner__copy">
      <h2>Ready to review some code?</h2>
      <p>Connect a repository or paste your code to get instant AI-powered feedback.</p>
      <Link href="/app/review" className="ap-btn ap-btn--primary ap-btn--md">Start Reviewing <ArrowRight size={16} /></Link>
    </div>
  </section>
);

export default ReviewBanner;
