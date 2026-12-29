'use client';

import { useCallback, useEffect, useState, type FormEvent, type KeyboardEvent } from 'react';
import Link from 'next/link';
import { DatabaseZap, FileCode2, FolderGit2, Loader2, RefreshCw, SearchX, Send, TriangleAlert } from 'lucide-react';
import { askApi, type AskRepository } from '@/api/askApi';
import { answerParts, isOpen, MAX_QUESTION, sourceLabel, sourceUrl, stepLabel, type RepoQuestionItem } from '@/lib/askCode';
import { timeAgo } from '@/lib/statsMath';
import AppShell from '../layouts/AppShell';

const message = (err: unknown) => (err instanceof Error ? err.message : 'Something went wrong. Please try again.');

function Answer({ item, repo }: { item: RepoQuestionItem; repo: AskRepository }) {
  if (isOpen(item)) return <p className="ap-ask__state" role="status"><Loader2 size={16} className="ap-ask__spin" /> {stepLabel(item)}…</p>;
  if (item.status === 'failed') return <p className="ap-ask__state ap-ask__state--bad"><TriangleAlert size={16} /> {item.error ?? 'This didn’t work. Please ask again.'}</p>;
  if (!item.answer || !item.commit) {
    return <p className="ap-ask__state"><SearchX size={16} className="ap-gold" /> I couldn’t find this in the code. It may still be there: try the words the code would use, like the name of a function or setting.</p>;
  }
  const urls = item.sources.map((s) => sourceUrl(repo.htmlUrl, item.commit!, s));
  return (
    <>
      <div className="ap-ask__answer">
        {answerParts(item.answer, item.sources.length).map((p, i) => {
          if (p.kind === 'block') return <pre key={i}><code>{p.text}</code></pre>;
          if (p.kind === 'code') return <code key={i} className="ap-pr__inline">{p.text}</code>;
          if (p.kind === 'strong') return <strong key={i}>{p.text}</strong>;
          if (p.kind === 'ref') return <a key={i} className="ap-ask__ref" href={urls[p.source!]} target="_blank" rel="noreferrer" aria-label={`Source ${p.text}: ${sourceLabel(item.sources[p.source!]!)}`}>{p.text}</a>;
          return <span key={i}>{p.text}</span>;
        })}
      </div>
      <ol className="ap-ask__sources" aria-label="Sources">
        {item.sources.map((s, i) => (
          <li key={i}><a href={urls[i]} target="_blank" rel="noreferrer"><b>{i + 1}</b><FileCode2 size={14} /><span>{sourceLabel(s)}</span></a></li>
        ))}
      </ol>
    </>
  );
}

function IndexCard({ repo, newer, canManage, busy, onBuild }: { repo: AskRepository; newer: boolean | null; canManage: boolean; busy: boolean; onBuild: () => void }) {
  const { index } = repo;
  const building = index?.status === 'building';
  const unfinished = index?.status === 'ready' && index.embedded < index.pieces;
  const button = (label: string, primary = false) =>
    canManage && (
      <button type="button" className={`ap-btn ap-btn--md ${primary ? 'ap-btn--primary' : 'ap-btn--ghost'}`} disabled={busy} onClick={onBuild}>
        {primary ? <DatabaseZap size={16} /> : <RefreshCw size={15} />} {label}
      </button>
    );
  let text = 'CodeSage first makes a searchable copy of the code. Small repositories take about a minute, large ones up to an hour.';
  if (building) text = index.commit ? 'Updating the index. You can keep asking about the older version.' : 'Reading the repository. You can ask as soon as this is done.';
  else if (index?.status === 'failed') text = index.note ?? 'Building the index failed.';
  else if (unfinished) text = `Ready to use. Search gets better while the rest is prepared: ${index.embedded} of ${index.pieces} pieces of code.`;
  else if (index) text = `${index.pieces} pieces of code are searchable.`;
  let label: string | null = null;
  if (!index) label = 'Build index';
  else if (index.status === 'failed') label = 'Try again';
  else if (!building && newer) label = 'Update index';
  // Only needed when the job stopped half way; it goes on where it was.
  else if (unfinished) label = 'Continue';
  return (
    <div className="ap-ask__index">
      <div>
        <p role="status">{building && <Loader2 size={15} className="ap-ask__spin" />}{index?.status === 'failed' && <TriangleAlert size={15} className="ap-gold" />}{text}</p>
        {index?.commit && (
          <small className="ap-muted">
            Version <code>{index.commit.slice(0, 7)}</code>{index.builtAt && <>, read {timeAgo(index.builtAt)}</>}{!building && newer === false && ' · up to date'}{!building && newer && <span className="ap-gold"> · GitHub has newer code</span>}
          </small>
        )}
        {!index && !canManage && <small className="ap-muted">Ask an owner or admin of this workspace to build it.</small>}
      </div>
      {label && button(label, !index?.commit)}
    </div>
  );
}

function AskBody({ notify }: { notify: (m: string) => void }) {
  const [repos, setRepos] = useState<AskRepository[] | null>(null);
  const [canManage, setCanManage] = useState(false);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [newer, setNewer] = useState<boolean | null>(null);
  const [items, setItems] = useState<RepoQuestionItem[] | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  const loadRepos = useCallback(async () => {
    const res = await askApi.repositories();
    setCanManage(res.canManage);
    setRepos(res.repositories);
    // Keep the choice; a repository that turned private is gone from the list.
    setSelected((old) => (res.repositories.some((r) => r.id === old) ? old : ((res.repositories.find((r) => r.index?.commit) ?? res.repositories[0])?.id ?? null)));
  }, []);
  useEffect(() => { loadRepos().catch(() => setFailed(true)); }, [loadRepos]);

  const repo = repos?.find((r) => r.id === selected) ?? null;
  const commit = repo?.index?.commit ?? null;

  // Follow the index while it is being built, more slowly while only the embeddings are missing.
  const wait = !repo?.index ? 0 : repo.index.status === 'building' ? 3_000 : repo.index.status === 'ready' && repo.index.embedded < repo.index.pieces ? 10_000 : 0;
  useEffect(() => {
    if (!wait) return;
    const timer = setInterval(() => { if (!document.hidden) loadRepos().catch(() => {}); }, wait);
    return () => clearInterval(timer);
  }, [wait, loadRepos]);

  useEffect(() => {
    setItems(null);
    if (selected === null) return;
    let current = true;
    askApi.questions(selected).then((r) => { if (current) setItems(r.items); }).catch((err) => { if (current) { setItems([]); notify(message(err)); } });
    return () => { current = false; };
  }, [selected, notify]);

  useEffect(() => {
    setNewer(null);
    if (selected === null || !commit) return;
    let current = true;
    askApi.hasNewer(selected).then((r) => { if (current) setNewer(r.newer); }).catch(() => {});
    return () => { current = false; };
  }, [selected, commit]);

  // Follow the questions that have no answer yet.
  const open = (items ?? []).filter(isOpen).map((q) => q.id).join(',');
  useEffect(() => {
    if (!open) return;
    let current = true;
    const timer = setInterval(async () => {
      const news = await Promise.all(open.split(',').map((id) => askApi.question(id).then((r) => r.item).catch(() => null)));
      if (!current) return;
      setItems((old) => old?.map((q) => news.find((n) => n?.id === q.id) ?? q) ?? null);
      // The repository may have turned private: its index is gone then.
      if (news.some((n) => n?.status === 'failed')) loadRepos().catch(() => {});
    }, 1_500);
    return () => { current = false; clearInterval(timer); };
  }, [open, loadRepos]);

  const build = async () => {
    if (!repo) return;
    setBusy(true);
    try {
      await askApi.buildIndex(repo.id);
    } catch (err) {
      notify(message(err));
    }
    await loadRepos().catch(() => {});
    setBusy(false);
  };

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!repo || busy || !text.trim()) return;
    setBusy(true);
    try {
      const { item } = await askApi.ask(repo.id, text);
      setItems((old) => [item, ...(old ?? [])]);
      setText('');
    } catch (err) {
      notify(message(err));
    }
    setBusy(false);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); }
  };

  if (failed) return <div className="ap-card ap-members__empty">Couldn’t load your repositories.</div>;
  if (!repos) return <div className="ap-card ap-members__empty">Loading…</div>;
  if (!repo) {
    return (
      <div className="ap-card ap-members__empty">
        <FolderGit2 size={28} className="ap-gold" />
        <h2>No public repositories</h2>
        <p>Questions work for public repositories connected to this workspace. Private ones are not supported yet.</p>
        <Link href="/app/repositories" className="ap-btn ap-btn--primary ap-btn--md">Go to Repositories</Link>
      </div>
    );
  }

  return (
    <>
      <div className="ap-card ap-ask__box">
        <label className="ap-ask__pick">
          <span>Repository</span>
          <select className="ap-input" value={repo.id} disabled={busy} onChange={(e) => setSelected(Number(e.target.value))}>
            {repos.map((r) => <option key={r.id} value={r.id}>{r.fullName}</option>)}
          </select>
        </label>
        <IndexCard repo={repo} newer={newer} canManage={canManage} busy={busy} onBuild={build} />
        {commit && (
          <form className="ap-ask__form" onSubmit={submit}>
            <textarea className="ap-input" rows={2} maxLength={MAX_QUESTION} aria-label="Your question" placeholder="Where are webhooks checked?" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKey} />
            <button type="submit" className="ap-btn ap-btn--primary ap-btn--md" disabled={busy || text.trim().length < 5}><Send size={15} /> Ask</button>
          </form>
        )}
      </div>

      {items?.map((q) => (
        <article className="ap-card ap-ask__item" key={q.id}>
          <header><h2>{q.question}</h2><small className="ap-muted">{timeAgo(q.createdAt)}</small></header>
          <Answer item={q} repo={repo} />
        </article>
      ))}
      <p className="ap-muted ap-members__foot">
        Answers come from an AI and can be wrong: open the sources to check. Only you see your questions. 20 questions a day.
      </p>
    </>
  );
}

export const AskCode = () => (
  <AppShell page="Ask the code">
    {({ notify }) => (
      <div className="ap-members">
        <div className="ap-welcome"><h1>Ask the code</h1><p>Ask how a repository works and get an answer with links to the exact lines.</p></div>
        <AskBody notify={notify} />
      </div>
    )}
  </AppShell>
);

export default AskCode;
