'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ExternalLink, FolderGit2, Github, Lock, RefreshCw, Unplug } from 'lucide-react';
import { authClient } from '@/lib/auth-client';
import AppShell from '../layouts/AppShell';

type ReviewMode = 'preview' | 'auto';
interface Repo { reviewMode: ReviewMode; repliesEnabled: boolean; secondReviewer: boolean; id: number; fullName: string; private: boolean; defaultBranch: string; htmlUrl: string }
interface Installation {
  id: number;
  accountLogin: string;
  accountType: string;
  repositorySelection: 'all' | 'selected';
  suspended: boolean;
  manageUrl: string | null;
  repositories: Repo[];
}
interface Data { configured: boolean; canManage: boolean; installations: Installation[]; connectedElsewhere: { id: string; name: string }[] }

/** It runs on public repositories only, and only while reviews wait for someone to publish them. */
const secondReviewerLabel = (r: Repo) => (r.private ? 'Public only' : !r.secondReviewer ? 'Off' : r.reviewMode === 'auto' ? 'Paused' : 'On');

const MODE_LABELS: Record<ReviewMode, string> = { preview: 'Preview first', auto: 'Post automatically' };

/** Messages for the ?error= / ?notice= the GitHub callback redirects back with. */
const CALLBACK_MESSAGES: Record<string, string> = {
  expired: 'That GitHub link expired or was started in another browser. Please try connecting again.',
  forbidden: 'Only workspace owners and admins can connect GitHub.',
  cancelled: 'GitHub connection was cancelled.',
  not_yours: 'GitHub says your account can’t access that installation, so it wasn’t linked.',
  not_configured: 'The GitHub App isn’t configured on this server.',
  github: 'Something went wrong talking to GitHub. Please try again.',
  requested: 'Install request sent. An owner of that GitHub organization needs to approve it.',
};

function RepositoriesBody({ notify }: { notify: (m: string) => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<number | null>(null);
  const [savingRepo, setSavingRepo] = useState<number | null>(null);
  const [switching, setSwitching] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch('/api/github/installations');
    if (!res.ok) return setFailed(true);
    setData(await res.json());
  }, []);

  useEffect(() => {
    load();
    const q = new URLSearchParams(window.location.search);
    const msg = q.get('error') ?? q.get('notice');
    if (msg) notify(CALLBACK_MESSAGES[msg] ?? 'GitHub connection failed.');
    const n = q.get('connected');
    if (n) notify(n === '1' ? 'GitHub connected.' : `${n} GitHub accounts connected.`);
    const elsewhere = q.get('elsewhere');
    if (elsewhere) notify(`${elsewhere.split(',').join(', ')} is already connected to another workspace. Disconnect it there first.`);
    if (q.toString()) window.history.replaceState(null, '', window.location.pathname);
  }, [load, notify]);

  // Reload so every part of the page belongs to the new workspace.
  const switchTo = async (organizationId: string) => {
    setSwitching(true);
    const { error } = await authClient.organization.setActive({ organizationId });
    if (error) { setSwitching(false); return notify(error.message || 'Couldn’t switch workspace.'); }
    window.location.assign('/app/repositories');
  };

  const refresh = async (inst: Installation) => {
    setBusy(inst.id);
    const res = await fetch(`/api/github/installations/${inst.id}`, { method: 'POST' });
    const body = await res.json().catch(() => ({}));
    setBusy(null);
    notify(res.ok ? `Repositories refreshed for ${inst.accountLogin}.` : body.error ?? 'Refresh failed.');
    load();
  };

  const save = async (repo: Repo, change: Partial<Pick<Repo, 'reviewMode' | 'repliesEnabled' | 'secondReviewer'>>, saved: string) => {
    setSavingRepo(repo.id);
    const res = await fetch(`/api/github/repositories/${repo.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(change),
    }).catch(() => null);
    const body = await res?.json().catch(() => null);
    if (res?.ok) await load();
    setSavingRepo(null);
    notify(res?.ok ? `${repo.fullName}: ${saved}.` : body?.error ?? 'Couldn’t save that.');
  };

  const disconnect = async (inst: Installation) => {
    if (!window.confirm(`Disconnect ${inst.accountLogin}? This uninstalls the CodeSage app from that GitHub account.`)) return;
    setBusy(inst.id);
    const res = await fetch(`/api/github/installations/${inst.id}`, { method: 'DELETE' });
    const body = await res.json().catch(() => ({}));
    setBusy(null);
    notify(res.ok ? `${inst.accountLogin} disconnected.` : body.error ?? 'Disconnect failed.');
    load();
  };

  if (failed) return <div className="ap-card ap-members__empty">Couldn’t load repositories.</div>;
  if (!data) return <div className="ap-card ap-members__empty">Loading…</div>;
  if (!data.configured) {
    return (
      <div className="ap-card ap-members__empty">
        <Github size={28} className="ap-gold" />
        <h2>GitHub isn’t set up on this server</h2>
        <p>Set the GITHUB_APP_* variables in the server environment to enable repository connections.</p>
      </div>
    );
  }

  const connectButtons = data.canManage && (
    <div className="ap-repo-connect">
      <a className="ap-btn ap-btn--primary ap-btn--md" href="/api/github/install"><Github size={16} /> Connect GitHub</a>
      <a className="ap-btn ap-btn--ghost ap-btn--md" href="/api/github/install?mode=link" title="Already installed the app? Sign in with GitHub to link it here.">Link existing install</a>
    </div>
  );

  if (data.installations.length === 0) {
    return (
      <div className="ap-card ap-members__empty">
        <FolderGit2 size={28} className="ap-gold" />
        <h2>No repositories connected</h2>
        {data.connectedElsewhere.map((w) => (
          <div className="ap-elsewhere" key={w.id}>
            <span>GitHub is connected in <strong>{w.name}</strong>.</span>
            <button type="button" className="ap-btn ap-btn--primary ap-btn--xs" disabled={switching} onClick={() => switchTo(w.id)}>Switch</button>
          </div>
        ))}
        <p>
          {data.canManage
            ? 'Install the CodeSage GitHub App on your account or organization and pick the repositories it may read. You can change the selection on GitHub at any time.'
            : 'Ask an owner or admin of this workspace to connect GitHub.'}
        </p>
        {connectButtons}
      </div>
    );
  }

  return (
    <>
      {data.installations.map((inst) => (
        <div className="ap-card" key={inst.id}>
          <div className="ap-repos__head ap-repo-inst">
            <div className="ap-panel-title">
              <div>
                <h2><Github size={17} /> {inst.accountLogin}{inst.suspended && <span className="ap-tag ap-tag--critical">Suspended</span>}</h2>
                <p>
                  {inst.accountType === 'Organization' ? 'Organization' : 'Personal account'} ·{' '}
                  {inst.repositorySelection === 'all' ? 'all repositories' : `${inst.repositories.length} selected ${inst.repositories.length === 1 ? 'repository' : 'repositories'}`}
                </p>
              </div>
            </div>
            {data.canManage && (
              <div className="ap-members__actions">
                {inst.manageUrl && (
                  <a className="ap-btn ap-btn--ghost ap-btn--xs" href={inst.manageUrl} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Manage on GitHub</a>
                )}
                <button type="button" className="ap-btn ap-btn--ghost ap-btn--xs" disabled={busy === inst.id} onClick={() => refresh(inst)}>
                  <RefreshCw size={14} /> Refresh
                </button>
                <button type="button" className="ap-btn ap-btn--ghost ap-btn--xs" disabled={busy === inst.id} onClick={() => disconnect(inst)}>
                  <Unplug size={14} /> Disconnect
                </button>
              </div>
            )}
          </div>
          {inst.repositories.length === 0 ? (
            <p className="ap-muted ap-repo-none">No repositories yet. Use “Manage on GitHub” to choose some, then Refresh.</p>
          ) : (
            <div className="ap-table-wrap">
              <table className="ap-table">
                <thead><tr><th>Repository</th><th>Default branch</th><th>Visibility</th><th>When a review is ready</th><th>Answers</th><th>Second reviewer</th></tr></thead>
                <tbody>
                  {inst.repositories.map((r) => (
                    <tr key={r.id}>
                      <td><a className="ap-link" href={r.htmlUrl} target="_blank" rel="noreferrer">{r.fullName}</a></td>
                      <td><code>{r.defaultBranch}</code></td>
                      <td>{r.private ? <span className="ap-repo-vis"><Lock size={13} /> Private</span> : 'Public'}</td>
                      <td>
                        {data.canManage ? (
                          <select className="ap-input" aria-label={`When a review of ${r.fullName} is ready`} value={r.reviewMode} disabled={savingRepo === r.id} onChange={(e) => { const mode = e.target.value as ReviewMode; save(r, { reviewMode: mode }, MODE_LABELS[mode].toLowerCase()); }}>
                            {Object.entries(MODE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                          </select>
                        ) : MODE_LABELS[r.reviewMode]}
                      </td>
                      <td>
                        {data.canManage ? (
                          <label className="ap-set__check">
                            <input type="checkbox" aria-label={`Answer /codesage questions in ${r.fullName}`} checked={r.repliesEnabled} disabled={savingRepo === r.id} onChange={(e) => save(r, { repliesEnabled: e.target.checked }, e.target.checked ? 'answers questions' : 'no longer answers questions')} /> {r.repliesEnabled ? 'On' : 'Off'}
                          </label>
                        ) : r.repliesEnabled ? 'On' : 'Off'}
                      </td>
                      <td>
                        {data.canManage ? (
                          <label className="ap-set__check">
                            <input type="checkbox" aria-label={`Second reviewer for ${r.fullName}`} checked={r.secondReviewer && !r.private} disabled={r.private || savingRepo === r.id} onChange={(e) => save(r, { secondReviewer: e.target.checked }, e.target.checked ? 'second reviewer on' : 'second reviewer off')} /> {secondReviewerLabel(r)}
                          </label>
                        ) : secondReviewerLabel(r)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ))}
      {connectButtons && <div>{connectButtons}</div>}
      <p className="ap-muted ap-members__foot">
        CodeSage reviews every new pull request in these repositories (drafts are skipped). <strong>Preview first</strong> keeps the review in CodeSage until an owner or admin publishes it (see roles in <Link href="/app/members" className="ap-link">Members</Link>). <strong>Post automatically</strong> puts it on the pull request straight away. Both appear in your review history.
      </p>
      <p className="ap-muted ap-members__foot">
        With <strong>Answers</strong> on, anyone who can push to the repository can write <code>/codesage</code> and a question in a pull request comment. Answers are posted straight away, also in repositories set to Preview first.
      </p>
      <p className="ap-muted ap-members__foot">
        With <strong>Second reviewer</strong> on, another AI model reviews each pull request as well, and the main one checks what only that model found. This finds more bugs, with a few more false alarms. It works on public repositories only, because the code goes to a second AI provider, and pauses while a repository is set to Post automatically.
      </p>
    </>
  );
}

export const Repositories = () => (
  <AppShell page="Repositories">
    {({ notify }) => (
      <div className="ap-members">
        <div className="ap-welcome"><h1>Repositories</h1><p>GitHub repositories this workspace can review.</p></div>
        <RepositoriesBody notify={notify} />
      </div>
    )}
  </AppShell>
);

export default Repositories;
