'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Zap, ArrowRight, AlertTriangle, Check, Lightbulb, Info } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { overviewApi, type ActivityItem } from '@/api/reviewApi';
import { timeAgo } from '@/lib/statsMath';

const ICONS: Record<ActivityItem['kind'], LucideIcon> = { critical: AlertTriangle, success: Check, suggestion: Lightbulb, info: Info };

export const ActivityPanel = () => {
  const [items, setItems] = useState<ActivityItem[] | null>(null);
  const [all, setAll] = useState(false);

  useEffect(() => {
    overviewApi.getActivity(10).then((d) => setItems(d.items)).catch(() => setItems([]));
  }, []);

  const shown = all ? items ?? [] : (items ?? []).slice(0, 4);

  return (
    <section className="ap-card ap-activity">
      <header className="ap-activity__head">
        <h2><Zap size={22} strokeWidth={1.6} className="ap-gold" /> Recent Activity</h2>
        {items && items.length > 4 && (
          <button type="button" className="ap-link" onClick={() => setAll((v) => !v)}>
            {all ? 'Show less' : 'View all'} <ArrowRight size={14} />
          </button>
        )}
      </header>
      {items === null ? (
        <p className="ap-activity__empty">Loading…</p>
      ) : items.length === 0 ? (
        <p className="ap-activity__empty">Nothing yet. Finished reviews and critical findings will show up here.</p>
      ) : (
        <ol className="ap-timeline">
          {shown.map((a) => {
            const Icon = ICONS[a.kind];
            return (
              <li key={a.id}>
                <span className={`ap-tl-dot ap-tl-dot--${a.kind}`}><Icon size={11} strokeWidth={3} /></span>
                <Link href={`/review/${a.reviewId}`} className="ap-tl-body">
                  <strong>{a.title}</strong>
                  <small>{a.detail} · {timeAgo(a.at)}</small>
                </Link>
                <span className={`ap-tag ap-tag--${a.kind}`}>{a.badge}</span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
};

export default ActivityPanel;
