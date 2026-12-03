'use client';

import React, { useState } from 'react';
import {
  GitPullRequest, GitMerge, FileCode2, MessageSquare, CheckCircle2, AlertTriangle,
  Sparkles, Check, ArrowRight,
} from 'lucide-react';

const FILES = [
  { name: 'src/api/payments.ts', add: 24, del: 9, state: 'warn' },
  { name: 'src/utils/auth.ts', add: 12, del: 6, state: 'ok' },
  { name: 'src/hooks/useCart.ts', add: 8, del: 2, state: 'ok' },
];

/** PR overview: review status, changed files, AI suggestion with Apply Fix. */
export const PullRequestMockup = () => {
  const [applied, setApplied] = useState(false);

  return (
    <div className="lp-window lp-pr">
      <div className="lp-pr__head">
        <div>
          <p className="lp-pr__title">
            <GitPullRequest size={17} /> Add retry logic to payment webhook
            <span className="lp-muted">#482</span>
          </p>
          <p className="lp-pr__sub">feature/payment-retry → main · 3 files changed</p>
        </div>
        <span className={`lp-status-pill ${applied ? '' : 'is-warn'}`}>
          {applied ? <><CheckCircle2 size={12} /> Approved</> : <><AlertTriangle size={12} /> Changes requested</>}
        </span>
      </div>

      <div className="lp-pr__body">
        <div className="lp-pr__files">
          <p className="lp-pr__label">Changed files</p>
          {FILES.map((f, i) => {
            const ok = f.state === 'ok' || applied;
            return (
              <div key={f.name} className={`lp-pr__file ${i === 0 ? 'is-active' : ''}`}>
                <FileCode2 size={14} />
                <span className="lp-pr__fname">{f.name}</span>
                <span className="lp-diffstat"><b>+{f.add}</b> <i>-{f.del}</i></span>
                {ok ? <CheckCircle2 size={14} className="lp-ok" /> : <AlertTriangle size={14} className="lp-warn" />}
              </div>
            );
          })}
          <div className="lp-pr__stats">
            <span><MessageSquare size={13} /> 4 comments</span>
            <span><GitMerge size={13} /> {applied ? 'Ready to merge' : 'Blocked'}</span>
          </div>
        </div>

        <div className="lp-pr__suggest">
          <p className="lp-pr__label"><Sparkles size={13} /> AI suggestion · payments.ts:42</p>
          <p className="lp-pr__msg">Webhook retries can double-charge. Make the handler idempotent by checking the event ID first.</p>
          <pre className="lp-diff">
            <div className="lp-diff__del">-  await chargeCustomer(event.data);</div>
            <div className="lp-diff__add">+  if (await seen(event.id)) return;</div>
            <div className="lp-diff__add">+  await chargeCustomer(event.data);</div>
            <div className="lp-diff__add">+  await markSeen(event.id);</div>
          </pre>
          <button
            type="button"
            className={`lp-btn lp-btn--primary lp-btn--xs ${applied ? 'is-done' : ''}`}
            onClick={() => setApplied((v) => !v)}
          >
            {applied ? <><Check size={13} /> Fix applied — undo</> : <>Apply Fix <ArrowRight size={13} /></>}
          </button>
        </div>
      </div>
    </div>
  );
};

export default PullRequestMockup;
