'use client';

import React, { useState } from 'react';
import { GitBranch, CheckCircle2, ArrowRight, FileCode2, Folder } from 'lucide-react';

/* Tokens: k=keyword f=function s=string p=prop t=tag v=plain */
const CODE = [
  [['k', 'export '], ['k', 'function '], ['f', 'ChatBox'], ['v', '({ messages }) {']],
  [['v', '  '], ['k', 'return '], ['v', '(']],
  [['v', '    '], ['t', '<div '], ['p', 'className'], ['v', '='], ['s', '"chat-container"'], ['t', '>']],
  [['v', '      {messages.'], ['f', 'map'], ['v', '((msg, index) => (']],
  [['v', '        '], ['t', '<div']],
  [['v', '          '], ['p', 'key'], ['v', '={index}'], ['flag', 'medium']],
  [['v', '          '], ['p', 'className'], ['v', '={'], ['s', '`message ${msg.role}`'], ['v', '}']],
  [['v', '          '], ['p', 'dangerouslySetInnerHTML'], ['v', '={{ __html: msg.text }}'], ['flag', 'high']],
  [['v', '        '], ['t', '/>']],
  [['v', '      ))}']],
  [['v', '    '], ['t', '</div>']],
  [['v', '  );']],
  [['v', '}']],
];

interface MockIssue { sev: string; label: string; title: string; desc: string; line: number }

const ISSUES: MockIssue[] = [
  {
    sev: 'high', label: 'High', title: 'Potential XSS vulnerability',
    desc: 'User input is rendered directly without sanitization.', line: 25,
  },
  {
    sev: 'medium', label: 'Medium', title: 'Avoid index as key',
    desc: 'Using the array index as a key can cause unnecessary re-renders.', line: 23,
  },
];

const SUGGESTIONS: MockIssue[] = [
  {
    sev: 'ok', label: 'Suggestion', title: 'Use semantic HTML',
    desc: 'Consider using <section> instead of <div> for better accessibility.', line: 20,
  },
  {
    sev: 'ok', label: 'Suggestion', title: 'Memoize the component',
    desc: 'Wrap ChatBox in React.memo to prevent unnecessary re-renders.', line: 18,
  },
];

const METRICS = [
  { label: 'Quality score', value: 86, suffix: '/100' },
  { label: 'Security', value: 72, suffix: '%' },
  { label: 'Maintainability', value: 91, suffix: '%' },
  { label: 'Performance', value: 88, suffix: '%' },
];

const IssueCard = ({ item }: { item: MockIssue }) => (
  <div className={`lp-issue lp-issue--${item.sev}`}>
    <span className={`lp-sev lp-sev--${item.sev}`}>{item.label}</span>
    <p className="lp-issue__title">{item.title}</p>
    <p className="lp-issue__desc">{item.desc}</p>
    <div className="lp-issue__foot">
      <span>Line {item.line}</span>
      <button type="button" className="lp-mini-btn">View Fix <ArrowRight size={11} /></button>
    </div>
  </div>
);

export const HeroMockup = () => {
  const [tab, setTab] = useState<string>('issues');

  return (
    <div className="lp-window lp-hero-mock">
      <div className="lp-window__bar">
        <span className="lp-dots"><i /><i /><i /></span>
        <span className="lp-window__path"><GitBranch size={12} /> main <span>›</span> src/components/ChatBox.tsx</span>
        <span className="lp-status-pill"><CheckCircle2 size={12} /> Review Complete</span>
      </div>

      <div className="lp-hero-mock__body">
        <aside className="lp-tree" aria-hidden="true">
          <p className="lp-tree__head">Explorer</p>
          <p><Folder size={12} /> src</p>
          <p className="lp-tree__indent"><Folder size={12} /> components</p>
          <p className="lp-tree__indent2 is-active"><FileCode2 size={12} /> ChatBox.tsx</p>
          <p className="lp-tree__indent2"><FileCode2 size={12} /> Header.tsx</p>
          <p className="lp-tree__indent"><Folder size={12} /> utils</p>
          <p className="lp-tree__indent2"><FileCode2 size={12} /> auth.ts</p>
          <p><FileCode2 size={12} /> App.tsx</p>
        </aside>

        <pre className="lp-code" aria-label="Code under review">
          {CODE.map((line, i) => {
            const flag = line.find(([k]) => k === 'flag');
            return (
              <div key={i} className={`lp-code__line ${flag ? `is-${flag[1]}` : ''}`}>
                <span className="lp-code__num">{18 + i}</span>
                <code>
                  {line.filter(([k]) => k !== 'flag').map(([k, text], j) => (
                    <span key={j} className={`tk-${k}`}>{text}</span>
                  ))}
                </code>
              </div>
            );
          })}
        </pre>

        <div className="lp-panel">
          <div className="lp-tabs" role="tablist">
            {[
              ['issues', 'Issues', 2],
              ['suggestions', 'Suggestions', 2],
              ['metrics', 'Metrics'],
            ].map(([id, label, count]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                className={`lp-tab ${tab === id ? 'is-active' : ''}`}
                onClick={() => setTab(String(id))}
              >
                {label}{count && <span className="lp-count">{count}</span>}
              </button>
            ))}
          </div>

          <div className="lp-panel__content" key={tab}>
            {tab === 'issues' && ISSUES.map((it) => <IssueCard key={it.title} item={it} />)}
            {tab === 'suggestions' && SUGGESTIONS.map((it) => <IssueCard key={it.title} item={it} />)}
            {tab === 'metrics' && (
              <div className="lp-metrics">
                {METRICS.map((m) => (
                  <div key={m.label} className="lp-metric">
                    <div className="lp-metric__row">
                      <span>{m.label}</span>
                      <strong>{m.value}{m.suffix}</strong>
                    </div>
                    <div className="lp-bar"><span style={{ width: `${m.value}%` }} /></div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default HeroMockup;
