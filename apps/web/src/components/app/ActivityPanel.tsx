'use client';

import React, { useState } from 'react';
import { Zap, ArrowRight, AlertTriangle, Check, Lightbulb, Info } from 'lucide-react';
import { ACTIVITY, type ActivityKind } from './data';
import type { LucideIcon } from 'lucide-react';

const ICONS: Record<ActivityKind, LucideIcon> = { critical: AlertTriangle, success: Check, suggestion: Lightbulb, info: Info };

export const ActivityPanel = () => {
  const [all, setAll] = useState(false);
  const items = all ? ACTIVITY : ACTIVITY.slice(0, 4);

  return (
    <section className="ap-card ap-activity">
      <header className="ap-activity__head">
        <h2><Zap size={22} strokeWidth={1.6} className="ap-gold" /> Recent Activity</h2>
        <button type="button" className="ap-link" onClick={() => setAll((v) => !v)}>
          {all ? 'Show less' : 'View all'} <ArrowRight size={14} />
        </button>
      </header>
      <ol className="ap-timeline">
        {items.map((a) => {
          const Icon = ICONS[a.kind];
          return (
            <li key={a.title}>
              <span className={`ap-tl-dot ap-tl-dot--${a.kind}`}><Icon size={11} strokeWidth={3} /></span>
              <div className="ap-tl-body">
                <strong>{a.title}</strong>
                <small>{a.prep || 'in'} {a.repo} · {a.time}</small>
              </div>
              <span className={`ap-tag ap-tag--${a.kind}`}>{a.badge}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
};

export default ActivityPanel;
