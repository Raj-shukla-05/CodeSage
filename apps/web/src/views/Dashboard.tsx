'use client';

import React, { useEffect, useState } from 'react';
import { settingsApi } from '@/api/settingsApi';
import { useReview } from '@/context/ReviewContext';
import type { ToastType } from '@/types';
import AppShell from '../layouts/AppShell';
import HistorySidebar from '../components/history/HistorySidebar';
import CodeEditor from '../components/editor/CodeEditor';
import ImprovedCode from '../components/review/ImprovedCode';
import ExplanationPanel from '../components/review/ExplanationPanel';
import IssueList from '../components/review/IssueList';
import SuggestionPanel from '../components/review/SuggestionPanel';
import ReviewNotes from '../components/review/ReviewNotes';
import PullRequestReview from '../components/review/PullRequestReview';
import Modal from '../components/common/Modal';
import Toast from '../components/common/Toast';
import Loader from '../components/common/Loader';
import { ArrowLeft, Play, AlertTriangle } from 'lucide-react';

export const Dashboard = () => {
  const {
    activeReview,
    submitCodeReview,
    fetchReviewDetails,
    removeReview,
    resetActiveReview,
    loadingReview,
    progress,
    error
  } = useReview();
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [defaultLanguage, setDefaultLanguage] = useState<string | null>(null);

  useEffect(() => {
    settingsApi.getReviewPreferences().then((d) => setDefaultLanguage(d.preferences.defaultLanguage)).catch(() => {});
  }, []);
  const [isDeleting, setIsDeleting] = useState(false);
  const [toastMessage, setToastMessage] = useState('');
  const [toastType, setToastType] = useState<ToastType>('info');

  const triggerToast = (msg: string, type: ToastType = 'info') => {
    setToastMessage(msg);
    setToastType(type);
  };

  const handleCodeSubmit = async (code: string, language: string) => {
    try {
      await submitCodeReview(code, language);
      triggerToast('Review complete.', 'success');
    } catch (err) {
      triggerToast((err instanceof Error && err.message) || 'Couldn’t review your code. Please try again.', 'error');
    }
  };

  const handleSelectReview = async (id: string) => {
    try {
      await fetchReviewDetails(id);
    } catch (err) {
      triggerToast('Failed to load review details.', 'error');
    }
  };

  const handleDeleteClick = (id: string) => {
    setDeleteTargetId(id);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTargetId) return;
    setIsDeleting(true);
    try {
      await removeReview(deleteTargetId);
      triggerToast('Review deleted.', 'success');
    } catch (err) {
      triggerToast('Couldn’t delete the review.', 'error');
    } finally {
      setIsDeleting(false);
      setDeleteTargetId(null);
    }
  };

  const isPr = activeReview?.source === 'github_pr';

  return (
    <AppShell page="Code Reviews">
      <div style={{
        display: 'grid',
        gridTemplateColumns: '300px 1fr',
        gap: '24px',
        width: '100%',
        alignItems: 'stretch'
      }} className="dashboard-grid">
        <div style={{ minWidth: 0 }}>
          <HistorySidebar
            activeReviewId={activeReview?._id || activeReview?.id}
            onSelectReview={handleSelectReview}
            onDeleteReview={handleDeleteClick}
          />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px', minWidth: 0 }}>
          
          {loadingReview ? (
            <div className="glass-panel" style={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: '480px',
              background: 'rgba(20, 21, 23, 0.4)'
            }}>
              <Loader message={progress?.message || 'Reviewing your code…'} />
            </div>
          ) : !activeReview ? (
            <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
              <div style={{ marginBottom: '16px' }}>
                <h1 style={{ fontFamily: "'Manrope', 'Inter', sans-serif", fontSize: 'clamp(26px, 2.6vw, 34px)', fontWeight: '800', letterSpacing: '-0.03em', color: '#f5f3ef', marginBottom: '6px' }}>
                  New code review
                </h1>
                <p style={{ fontSize: '1rem', color: '#d6d3cc' }}>
                  Paste your code, choose a language, and get a review with suggested fixes.
                </p>
              </div>
              <CodeEditor onSubmit={handleCodeSubmit} loading={loadingReview} defaultLanguage={defaultLanguage} />
            </div>
          ) : (
            <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
              <div className="glass-panel" style={{
                padding: '12px 20px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '12px',
                background: 'rgba(242, 216, 181, 0.05)'
              }}>
                <button
                  onClick={resetActiveReview}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    cursor: 'pointer',
                    color: '#f5f3ef',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    fontSize: '0.85rem',
                    fontWeight: '700',
                    transition: 'color 0.2s'
                  }}
                  onMouseOver={(e) => e.currentTarget.style.color = 'var(--primary)'}
                  onMouseOut={(e) => e.currentTarget.style.color = '#f5f3ef'}
                >
                  <ArrowLeft size={16} />
                  <span>New review</span>
                </button>

                {!isPr && (
                  <div style={{ fontSize: '0.82rem', fontWeight: '600', color: 'var(--text-secondary)' }}>
                    Language: <strong style={{ textTransform: 'uppercase', color: 'var(--secondary)' }}>{activeReview.language}</strong>
                  </div>
                )}
              </div>
              {isPr ? <PullRequestReview review={activeReview} onToast={triggerToast} /> : <>
              <ReviewNotes notes={activeReview.notes} />
              <div className="split-viewer">
                <div className="glass-panel" style={{
                  display: 'flex',
                  flexDirection: 'column',
                  overflow: 'hidden',
                  minHeight: '480px'
                }}>
                  <div style={{
                    padding: '12px 18px',
                    borderBottom: '1px solid rgba(255, 255, 255, 0.05)',
                    background: 'rgba(224, 112, 95, 0.05)', // Subtle red tint
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px'
                  }}>
                    <Play size={16} color="var(--severity-critical)" style={{ transform: 'rotate(90deg)' }} />
                    <span style={{ fontSize: '0.9rem', fontWeight: '700', color: '#ec9585' }}>Original code</span>
                  </div>

                  <div style={{ display: 'flex', flex: 1, background: '#121315' }}>
                    <div style={{
                      width: '46px',
                      padding: '14px 8px',
                      textAlign: 'right',
                      fontFamily: 'var(--font-mono)',
                      fontSize: '0.82rem',
                      color: '#4c4d52',
                      borderRight: '1px solid rgba(255, 255, 255, 0.03)',
                      background: '#0f1011',
                      userSelect: 'none',
                      lineHeight: '1.6',
                      whiteSpace: 'pre'
                    }}>
                      {Array.from({ length: Math.max(1, (activeReview.originalCode || '').split('\n').length) }).map((_, idx) => (
                        <div key={idx} style={{ height: '1.35rem' }}>{idx + 1}</div>
                      ))}
                    </div>

                    <pre style={{
                      flex: 1,
                      margin: 0,
                      padding: '14px 16px',
                      color: '#b5b2ab',
                      fontFamily: 'var(--font-mono)',
                      fontSize: '0.85rem',
                      lineHeight: '1.6',
                      overflowX: 'auto',
                      overflowY: 'auto',
                      whiteSpace: 'pre',
                      maxHeight: '480px'
                    }}>
                      <code>{activeReview.originalCode}</code>
                    </pre>
                  </div>
                </div>
                <ImprovedCode
                  code={activeReview.improvedCode}
                  language={activeReview.language}
                  onToast={triggerToast}
                />
              </div>
              <ExplanationPanel explanation={activeReview.explanation} />
              <div style={{
                display: 'grid',
                gridTemplateColumns: '1.2fr 0.8fr',
                gap: '24px'
              }} className="bottom-grid">
                <IssueList issues={activeReview.detectedIssues} />
                <SuggestionPanel suggestions={activeReview.suggestions} />
              </div>
              </>}

            </div>
          )}
        </div>
      </div>
      <Modal
        isOpen={deleteTargetId !== null}
        onClose={() => setDeleteTargetId(null)}
        title="Delete review"
        confirmText="Delete"
        onConfirm={handleConfirmDelete}
        confirmVariant="danger"
        loading={isDeleting}
      >
        <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
          <AlertTriangle size={24} color="var(--severity-critical)" style={{ flexShrink: 0 }} />
          <div>
            <p style={{ fontWeight: '600', color: '#f5f3ef', marginBottom: '6px' }}>Delete this review?</p>
            <p>It will be removed from your history. This can’t be undone.</p>
          </div>
        </div>
      </Modal>
      <Toast
        message={toastMessage}
        type={toastType}
        onClose={() => setToastMessage('')}
      />

      <style>{`
        @media (max-width: 900px) {
          .dashboard-grid {
            grid-template-columns: 1fr !important;
          }
          .bottom-grid {
            grid-template-columns: 1fr !important;
          }
        }
      `}</style>
    </AppShell>
  );
};

export default Dashboard;
