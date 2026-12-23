'use client';

import React from 'react';
import { GitPullRequest, Terminal, Calendar, AlertCircle, Trash2, ArrowRight } from 'lucide-react';
import { formatDate } from '../../utils/formatDate';
import { reviewLabel } from '@/lib/prReview';
import type { HistoryItem } from '@/types';

export const HistoryCard = ({ review, active, onClick, onDelete }: { review: HistoryItem; active: boolean; onClick: (id: string) => void; onDelete: (id: string) => void }) => {
  const { _id, detectedIssues = [], createdAt } = review;
  const isPr = Boolean(review.prNumber);
  const Icon = isPr ? GitPullRequest : Terminal;

  const handleDelete = (e: React.MouseEvent) => {
    e.stopPropagation(); // Avoid triggering card selection click
    onDelete(_id);
  };

  const getIssuesSummaryText = () => {
    if (!detectedIssues || detectedIssues.length === 0) return 'Clean Code';
    
    const count = detectedIssues.length;
    return `${count} ${count === 1 ? 'issue' : 'issues'} found`;
  };

  return (
    <div 
      onClick={() => onClick(review._id)}
      className="glass-panel"
      style={{
        padding: '12px 14px',
        background: active ? 'rgba(242, 216, 181, 0.08)' : 'rgba(27, 28, 31, 0.25)',
        borderColor: active ? 'var(--primary)' : 'rgba(255, 255, 255, 0.04)',
        boxShadow: active ? '0 0 16px rgba(242, 216, 181, 0.15)' : 'none',
        borderRadius: '8px',
        cursor: 'pointer',
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
        position: 'relative',
        transition: 'all 0.2s ease'
      }}
    >
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <Icon size={14} color={active ? 'var(--primary)' : 'var(--text-secondary)'} style={{ flexShrink: 0 }} />
          <span style={{
            fontSize: '0.82rem',
            fontWeight: '700',
            textTransform: isPr ? 'none' : 'uppercase',
            letterSpacing: isPr ? 'normal' : '0.05em',
            overflowWrap: 'anywhere',
            color: active ? '#f5f3ef' : 'var(--text-secondary)'
          }}>{isPr ? reviewLabel(review) : review.language}</span>
        </div>

        <button
          onClick={handleDelete}
          style={{
            background: 'transparent',
            border: 'none',
            cursor: 'pointer',
            color: 'var(--text-muted)',
            padding: '2px',
            borderRadius: '4px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            transition: 'color 0.2s'
          }}
          onMouseOver={(e) => e.currentTarget.style.color = '#e0705f'}
          onMouseOut={(e) => e.currentTarget.style.color = 'var(--text-muted)'}
          title="Delete History Item"
        >
          <Trash2 size={13} style={{ pointerEvents: 'none' }} />
        </button>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.74rem', color: 'var(--text-muted)' }}>
        <Calendar size={12} />
        <span>{formatDate(createdAt)}</span>
      </div>
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginTop: '2px'
      }}>
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '4px',
          fontSize: '0.76rem',
          fontWeight: '600',
          color: detectedIssues.length > 0 ? '#ec9585' : '#a9d8b8'
        }}>
          <AlertCircle size={12} />
          <span>{getIssuesSummaryText()}</span>
        </div>

        {active && (
          <ArrowRight size={14} color="var(--primary)" style={{
            filter: 'drop-shadow(0 0 4px rgba(242, 216, 181, 0.5))'
          }} />
        )}
      </div>
    </div>
  );
};

export default HistoryCard;
