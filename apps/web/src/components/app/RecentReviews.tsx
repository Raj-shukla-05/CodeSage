'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { ScanSearch, ArrowRight, Github } from 'lucide-react';
import type { RecentReview } from '@/api/reviewApi';
import { matchesReview, reviewLabel } from '@/lib/prReview';
import { formatDuration, issueLabel, timeAgo } from '@/lib/statsMath';

export const RecentReviews = ({ reviews, query }: { reviews: RecentReview[] | null; query: string }) => {
  const rows = useMemo(() => {
    const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return (reviews ?? []).filter((r) =>
      terms.every((t) => matchesReview(r, t) || r.author.toLowerCase().includes(t)),
    );
  }, [reviews, query]);

  return (
    <section className="ap-card ap-repos">
      <header className="ap-repos__head">
        <div className="ap-panel-title">
          <ScanSearch size={26} strokeWidth={1.5} className="ap-gold" />
          <div>
            <h2>Recent Reviews</h2>
            <p>The latest reviews in this workspace.</p>
          </div>
        </div>
        <div className="ap-repos__tools">
          <Link href="/app/repositories" className="ap-btn ap-btn--ghost ap-btn--md"><Github size={17} /> Connect GitHub</Link>
          <Link href="/app/review" className="ap-btn ap-btn--primary ap-btn--md">New review <ArrowRight size={15} /></Link>
        </div>
      </header>

      <div className="ap-table-wrap">
        <table className="ap-table">
          <thead>
            <tr><th>Review</th><th>Findings</th><th>Run by</th><th>When</th><th>Time</th><th aria-label="Open" /></tr>
          </thead>
          <tbody>
            {reviews === null && (
              <tr><td colSpan={6} className="ap-empty">Loading…</td></tr>
            )}
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="ap-cell-review">
                  <strong>{reviewLabel(r)}</strong>
                  {r.prTitle && <small className="ap-muted">{r.prTitle}</small>}
                </td>
                <td className="ap-cell-findings">
                  <span className={`ap-status ap-status--${r.critical ? 'err' : r.serious ? 'warn' : 'ok'}`}>
                    {r.critical ? `${r.critical} critical` : r.serious ? `${r.serious} high` : issueLabel(r.issues)}
                  </span>
                  {(r.critical > 0 || r.serious > 0) && <small className="ap-muted">{issueLabel(r.issues)} in total</small>}
                </td>
                <td>{r.author}</td>
                <td>{timeAgo(r.createdAt)}</td>
                <td>{formatDuration(r.durationMs)}</td>
                <td>
                  <Link href={`/review/${r.id}`} className="ap-btn ap-btn--ghost ap-btn--xs">Open <ArrowRight size={14} /></Link>
                </td>
              </tr>
            ))}
            {reviews !== null && reviews.length === 0 && (
              <tr>
                <td colSpan={6} className="ap-empty">
                  No reviews in this workspace yet. <Link href="/app/review" className="ap-link">Run your first review <ArrowRight size={14} /></Link>
                </td>
              </tr>
            )}
            {reviews !== null && reviews.length > 0 && rows.length === 0 && (
              <tr><td colSpan={6} className="ap-empty">No reviews match “{query}”.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
};

export default RecentReviews;
