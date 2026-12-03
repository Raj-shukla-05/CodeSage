'use client';

import React, { useCallback, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Layers, Search, ChevronDown, Github, ArrowRight, MoreVertical, Check, ExternalLink, EyeOff,
} from 'lucide-react';
import { REPOS, LANG_COLORS, type Repo } from './data';
import { useClickOutside } from './useClickOutside';

const STATUS = {
  healthy: { label: 'Healthy', cls: 'ok' },
  issues: { label: 'Issues Found', cls: 'warn' },
};

const LanguageFilter = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useClickOutside(ref, close, open);
  const options = ['All Languages', ...Object.keys(LANG_COLORS)];
  return (
    <div className="ap-pop" ref={ref}>
      <button type="button" className="ap-select" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {value} <ChevronDown size={16} className={`ap-chev ${open ? 'is-up' : ''}`} />
      </button>
      {open && (
        <div className="ap-menu ap-menu--right">
          {options.map((o) => (
            <button key={o} type="button" className="ap-menu__item" onClick={() => { onChange(o); close(); }}>
              {LANG_COLORS[o] && <span className="ap-lang-dot" style={{ background: LANG_COLORS[o] }} />}
              {o} {value === o && <Check size={14} className="ap-menu__check" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

const RowMenu = ({ repo, onHide, notify }: { repo: Repo; onHide: (name: string) => void; notify: (msg: string) => void }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useClickOutside(ref, close, open);
  return (
    <div className="ap-pop" ref={ref}>
      <button type="button" className="ap-icon-btn ap-icon-btn--sm" aria-label={`More options for ${repo.name}`} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <MoreVertical size={17} />
      </button>
      {open && (
        <div className="ap-menu ap-menu--right">
          <button type="button" className="ap-menu__item" onClick={() => { close(); notify('Opening repositories on GitHub needs the GitHub integration.'); }}>
            <ExternalLink size={14} /> Open on GitHub
          </button>
          <button type="button" className="ap-menu__item" onClick={() => { close(); onHide(repo.name); }}>
            <EyeOff size={14} /> Hide from list
          </button>
        </div>
      )}
    </div>
  );
};

export const RepositoryTable = ({ query, notify }: { query: string; notify: (msg: string) => void }) => {
  const router = useRouter();
  const [local, setLocal] = useState('');
  const [lang, setLang] = useState('All Languages');
  const [hidden, setHidden] = useState<string[]>([]);

  const rows = useMemo(() => {
    const q = `${query} ${local}`.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return REPOS.filter((r) => !hidden.includes(r.name)
      && (lang === 'All Languages' || r.language === lang)
      && q.every((t) => r.name.includes(t) || r.language.toLowerCase().includes(t)));
  }, [query, local, lang, hidden]);

  return (
    <section className="ap-card ap-repos">
      <header className="ap-repos__head">
        <div className="ap-panel-title">
          <Layers size={26} strokeWidth={1.5} className="ap-gold" />
          <div>
            <h2>Your Repositories</h2>
            <p>Monitor your connected projects.</p>
          </div>
        </div>
        <div className="ap-repos__tools">
          <label className="ap-search">
            <Search size={17} />
            <input type="search" placeholder="Search repositories..." value={local} onChange={(e) => setLocal(e.target.value)} />
          </label>
          <LanguageFilter value={lang} onChange={setLang} />
          <button
            type="button"
            className="ap-btn ap-btn--primary ap-btn--md"
            onClick={() => notify('GitHub integration isn’t available yet — the repositories shown are sample data.')}
          >
            <Github size={17} /> Connect GitHub
          </button>
        </div>
      </header>

      <div className="ap-table-wrap">
        <table className="ap-table">
          <thead>
            <tr>
              <th>Repository</th><th>Language</th><th>Last Reviewed</th><th>Open PRs</th><th>Status</th><th className="ap-center">Action</th><th aria-label="More" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.name}>
                <td>
                  <div className="ap-repo">
                    <Github size={22} strokeWidth={1.6} />
                    <span><strong>{r.name}</strong><small>owner: {r.owner}</small></span>
                  </div>
                </td>
                <td><span className="ap-lang"><span className="ap-lang-dot" style={{ background: LANG_COLORS[r.language] }} />{r.language}</span></td>
                <td>{r.reviewed}</td>
                <td>{r.prs}</td>
                <td><span className={`ap-status ap-status--${STATUS[r.status].cls}`}>{STATUS[r.status].label}</span></td>
                <td className="ap-center">
                  <button type="button" className="ap-btn ap-btn--ghost ap-btn--xs" onClick={() => router.push('/app/review')}>
                    Review <ArrowRight size={14} />
                  </button>
                </td>
                <td><RowMenu repo={r} notify={notify} onHide={(n) => setHidden((h) => [...h, n])} /></td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="ap-empty">
                  No repositories match your filters.{' '}
                  <button type="button" className="ap-link" onClick={() => { setLocal(''); setLang('All Languages'); setHidden([]); }}>Reset</button>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
};

export default RepositoryTable;
