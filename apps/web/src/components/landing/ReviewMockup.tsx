'use client';

import React, { useState } from 'react';
import {
  GitPullRequest, FolderGit2, BarChart3, Settings, Crown, FileText, Copy, Check,
  ArrowRight, CornerDownRight, ChevronRight,
} from 'lucide-react';
import { LogoMark } from './Logo';

const NAV = [
  { icon: GitPullRequest, label: 'Pull Requests', active: true },
  { icon: FolderGit2, label: 'Repositories' },
  { icon: BarChart3, label: 'Analytics' },
  { icon: Settings, label: 'Settings' },
];

/** App-style mockup: sidebar + file review thread with Apply Fix. */
export const ReviewMockup = () => {
  const [tab, setTab] = useState<string>('files');
  const [applied, setApplied] = useState(false);
  const [copied, setCopied] = useState(false);

  const copy = () => {
    navigator.clipboard?.writeText("import { z } from 'zod';").catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="lp-window lp-app">
      <aside className="lp-app__side">
        <nav>
          {NAV.map(({ icon: Icon, label, active }) => (
            <span key={label} className={`lp-app__nav ${active ? 'is-active' : ''}`}>
              <Icon size={16} /> {label}
            </span>
          ))}
        </nav>
        <div className="lp-upgrade">
          <p className="lp-upgrade__title"><Crown size={15} /> Upgrade to Pro</p>
          <p className="lp-upgrade__desc">Unlock advanced AI features and team tools.</p>
          <a href="#pricing" className="lp-btn lp-btn--primary lp-btn--xs">Upgrade</a>
        </div>
      </aside>

      <div className="lp-app__main">
        <div className="lp-tabs lp-tabs--app" role="tablist">
          {[['files', 'Files Changed', 2], ['comments', 'Comments', 4], ['checks', 'Checks', 1]].map(([id, label, n]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className={`lp-tab ${tab === id ? 'is-active' : ''}`}
              onClick={() => setTab(String(id))}
            >
              {label} <span className="lp-count">{n}</span>
            </button>
          ))}
          <ChevronRight size={15} className="lp-tabs__more" />
        </div>

        {tab === 'checks' ? (
          <div className="lp-app__body">
            {['Security scan', 'Type safety', 'Performance budget'].map((c, i) => (
              <div key={c} className="lp-checkrow">
                <span className={`lp-dot ${i === 0 ? 'is-warn' : 'is-ok'}`} />
                <span>{c}</span>
                <span className="lp-muted">{i === 0 ? '1 warning' : 'Passed'}</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="lp-app__body">
            <div className="lp-file">
              <span><FileText size={15} /> src/utils/auth.ts</span>
              <span className="lp-diffstat"><b>+12</b> <i>-6</i></span>
            </div>

            <div className="lp-comment">
              <span className="lp-comment__avatar"><LogoMark size={20} /></span>
              <div className="lp-comment__content">
                <p className="lp-comment__meta"><strong>CodeSage</strong> <span>2m ago</span></p>
                <p>Consider adding input validation here to prevent unexpected errors.</p>
                <button
                  type="button"
                  className={`lp-mini-btn lp-mini-btn--float ${applied ? 'is-done' : ''}`}
                  onClick={() => setApplied(true)}
                >
                  {applied ? <><Check size={11} /> Applied</> : <>Apply Fix <ArrowRight size={11} /></>}
                </button>
              </div>
            </div>

            <div className="lp-reply">
              <p><CornerDownRight size={14} /> You can use Zod for runtime validation.</p>
              <div className="lp-snippet">
                <code>
                  <span className="tk-k">import</span> {'{ '}<span className="tk-v">z</span>{' }'}{' '}
                  <span className="tk-k">from</span> <span className="tk-s">'zod'</span>;
                </code>
                <button type="button" className="lp-icon-btn" onClick={copy} aria-label="Copy snippet">
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default ReviewMockup;
