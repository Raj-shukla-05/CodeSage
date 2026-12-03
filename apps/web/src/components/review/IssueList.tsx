'use client';

import React, { useState } from 'react';
import { AlertCircle, ChevronDown, ChevronUp, AlertOctagon, Zap, ShieldAlert, CheckCircle2, RefreshCw } from 'lucide-react';
import type { Issue } from '@/types';

export const IssueList = ({ issues = [] }: { issues?: Issue[] }) => {
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);

  const toggleExpand = (index: number) => {
    setExpandedIndex(expandedIndex === index ? null : index);
  };

  const getSeverityBadge = (severity: string) => {
    switch (severity?.toLowerCase()) {
      case 'critical':
        return <span className="badge badge-critical">Critical</span>;
      case 'high':
        return <span className="badge badge-high">High</span>;
      case 'medium':
        return <span className="badge badge-medium">Medium</span>;
      case 'low':
      default:
        return <span className="badge badge-low">Low</span>;
    }
  };

  const getIssueIcon = (type: string) => {
    switch (type?.toLowerCase()) {
      case 'security':
        return <ShieldAlert size={18} color="#e0705f" />;
      case 'bug':
        return <AlertOctagon size={18} color="#e08a4f" />;
      case 'performance':
        return <Zap size={18} color="#d9a441" />;
      case 'style':
      case 'readability':
      default:
        return <CheckCircle2 size={18} color="#8fb3c9" />;
    }
  };

  if (!issues || issues.length === 0) {
    return (
      <div className="glass-panel" style={{
        padding: '24px',
        textAlign: 'center',
        color: 'var(--text-secondary)'
      }}>
        <CheckCircle2 size={36} color="#7cc495" style={{
          margin: '0 auto 12px auto',
          display: 'block',
          filter: 'drop-shadow(0 0 8px rgba(124, 196, 149, 0.3))'
        }} />
        <h4 style={{ color: '#f5f3ef', marginBottom: '4px', fontWeight: '600' }}>No issues found</h4>
        <p style={{ fontSize: '0.85rem' }}>Nothing to flag in this code.</p>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
        <AlertCircle size={18} color="#c99a4a" />
        <h3 style={{ fontSize: '1rem', fontWeight: '700', color: '#f5f3ef' }}>
          Detected Issues ({issues.length})
        </h3>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {issues.map((issue, idx) => {
          const isExpanded = expandedIndex === idx;
          const hasLineNumber = issue.line !== null && issue.line !== undefined;
          
          return (
            <div 
              key={idx}
              className="glass-panel"
              style={{
                borderRadius: '8px',
                borderLeft: `3px solid ${
                  issue.severity === 'critical' ? 'var(--severity-critical)' :
                  issue.severity === 'high' ? 'var(--severity-high)' :
                  issue.severity === 'medium' ? 'var(--severity-medium)' : 'var(--severity-low)'
                }`,
                background: 'rgba(27, 28, 31, 0.3)',
                overflow: 'hidden'
              }}
            >
              <div 
                onClick={() => toggleExpand(idx)}
                style={{
                  padding: '12px 16px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  cursor: 'pointer',
                  userSelect: 'none',
                  gap: '12px'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flex: 1 }}>
                  {getIssueIcon(issue.type)}
                  
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                    <span style={{ 
                      fontSize: '0.9rem', 
                      fontWeight: '600',
                      color: '#f5f3ef' 
                    }}>
                      {issue.description.substring(0, 75)}
                      {issue.description.length > 75 ? '...' : ''}
                    </span>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      Category: <strong style={{ textTransform: 'capitalize', color: 'var(--text-secondary)' }}>{issue.type}</strong>
                      {hasLineNumber && ` | Line ${issue.line}`}
                    </span>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  {getSeverityBadge(issue.severity)}
                  {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </div>
              </div>
              {isExpanded && (
                <div style={{
                  padding: '0 16px 16px 44px',
                  fontSize: '0.88rem',
                  color: '#d6d3cc',
                  borderTop: '1px solid rgba(255, 255, 255, 0.03)',
                  background: 'rgba(16, 17, 18, 0.2)'
                }}>
                  <div style={{ marginTop: '12px', marginBottom: '12px' }}>
                    <strong style={{ color: '#f5f3ef', display: 'block', marginBottom: '4px' }}>Description</strong>
                    <p style={{ lineHeight: '1.5' }}>{issue.description}</p>
                  </div>
                  
                  {issue.recommendation && (
                    <div style={{
                      padding: '10px 14px',
                      background: 'rgba(242, 216, 181, 0.05)',
                      border: '1px dashed rgba(242, 216, 181, 0.2)',
                      borderRadius: '6px',
                      marginTop: '8px'
                    }}>
                      <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        marginBottom: '4px',
                        color: '#e6c79a',
                        fontWeight: '600'
                      }}>
                        <RefreshCw size={14} />
                        <span>Suggested fix</span>
                      </div>
                      <p style={{ fontSize: '0.84rem', lineHeight: '1.5', color: '#f2d8b5' }}>
                        {issue.recommendation}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default IssueList;
