'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { Monitor, Trash2, LogOut, Check } from 'lucide-react';
import { authClient } from '@/lib/auth-client';
import { timeAgo } from '@/lib/statsMath';
import type { SessionUser } from '@/types';
import { Field, NoticeLine, Section, errText, type Notice } from './ui';

interface AccountRow { id: string; providerId: string; accountId: string }
interface SessionRow { id: string; token: string; userAgent?: string | null; ipAddress?: string | null; updatedAt: string | Date; createdAt: string | Date }

/** "Chrome on Windows" from a user-agent string (good enough for a sessions list). */
function describeAgent(ua?: string | null): string {
  if (!ua) return 'Unknown device';
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : /curl/i.test(ua) ? 'curl' : 'Browser';
  const os = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : '';
  return os ? `${browser} on ${os}` : browser;
}

const GitHubMark = () => (
  <svg width="18" height="18" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
    <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
  </svg>
);

export function ProfileTab({ user, notify }: { user: SessionUser | null; notify: (m: string) => void }) {
  const { data: sessionData } = authClient.useSession();
  const currentToken = sessionData?.session.token;
  const [accounts, setAccounts] = useState<AccountRow[] | null>(null);
  const [sessions, setSessions] = useState<SessionRow[] | null>(null);
  const [sessionsError, setSessionsError] = useState('');

  const loadAccounts = useCallback(async () => {
    const { data } = await authClient.listAccounts();
    setAccounts((data as AccountRow[] | null) ?? []);
  }, []);
  const loadSessions = useCallback(async () => {
    const { data, error } = await authClient.listSessions();
    // Better Auth only lists sessions to someone who signed in within the last day.
    if (error) return setSessionsError(error.code === 'SESSION_NOT_FRESH' ? 'For your security, this list only shows within a day of signing in. Log out and sign in again to see it.' : 'Couldn’t load your devices. Refresh to try again.');
    setSessionsError('');
    setSessions(((data as SessionRow[] | null) ?? []).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))));
  }, []);

  useEffect(() => {
    loadAccounts();
    loadSessions();
    const p = new URLSearchParams(window.location.search);
    if (p.get('linked')) notify('GitHub connected.');
    if (p.get('error')) notify('Couldn’t connect GitHub. It may already be linked to another CodeSage account.');
  }, [loadAccounts, loadSessions, notify]);

  const hasPassword = accounts?.some((a) => a.providerId === 'credential') ?? false;
  const hasGitHub = accounts?.some((a) => a.providerId === 'github') ?? false;

  if (!user) return null;
  return (
    <div className="ap-set-list">
      <NameSection user={user} />
      <EmailSection user={user} />
      <PasswordSection hasPassword={hasPassword} loaded={accounts !== null} email={user.email} onChanged={loadSessions} />
      <Section title="Connected accounts" description="Sign in with GitHub as well as your email. GitHub is also needed for repository reviews later.">
        <div className="ap-set__row">
          <span className="ap-set__provider"><GitHubMark /> GitHub {hasGitHub && <span className="ap-set__pill"><Check size={12} /> Connected</span>}</span>
          {accounts === null ? null : hasGitHub ? (
            <DisconnectGitHub accountId={accounts.find((a) => a.providerId === 'github')!.accountId} canDisconnect={hasPassword} onDone={loadAccounts} notify={notify} />
          ) : (
            <button type="button" className="ap-btn ap-btn--ghost ap-btn--sm"
              onClick={async () => {
                const { error } = await authClient.linkSocial({
                  provider: 'github',
                  callbackURL: '/app/settings?tab=profile&linked=1',
                  errorCallbackURL: '/app/settings?tab=profile',
                });
                if (error) notify(errText(error, 'Couldn’t start GitHub linking.'));
              }}>
              Connect GitHub
            </button>
          )}
        </div>
      </Section>
      <Section title="Where you’re signed in" description="Sign out devices you don’t recognise or no longer use.">
        {sessionsError ? <p className="ap-set__text">{sessionsError}</p> : sessions === null ? <p className="ap-muted">Loading…</p> : (
          <>
            <ul className="ap-sessions">
              {sessions.map((s) => {
                const current = s.token === currentToken;
                return (
                  <li key={s.id}>
                    <Monitor size={18} className="ap-muted" />
                    <span className="ap-sessions__what">
                      <strong>{describeAgent(s.userAgent)} {current && <span className="ap-set__pill"><Check size={12} /> This device</span>}</strong>
                      <small>{s.ipAddress || 'Unknown IP'} · active {timeAgo(String(s.updatedAt))}</small>
                    </span>
                    {!current && (
                      <button type="button" className="ap-btn ap-btn--ghost ap-btn--xs"
                        onClick={async () => {
                          const { error } = await authClient.revokeSession({ token: s.token });
                          if (error) return notify(errText(error, 'Couldn’t sign out that device.'));
                          notify('Device signed out.');
                          loadSessions();
                        }}>
                        Sign out
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
            {sessions.length > 1 && (
              <button type="button" className="ap-btn ap-btn--ghost ap-btn--sm"
                onClick={async () => {
                  const { error } = await authClient.revokeOtherSessions();
                  if (error) return notify(errText(error, 'Couldn’t sign out other devices.'));
                  notify('Signed out of all other devices.');
                  loadSessions();
                }}>
                <LogOut size={15} /> Sign out all other devices
              </button>
            )}
          </>
        )}
      </Section>
      <DeleteAccountSection hasPassword={hasPassword} />
    </div>
  );
}

function NameSection({ user }: { user: SessionUser }) {
  const [name, setName] = useState(user.name);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 2 || trimmed.length > 60) return setNotice({ kind: 'err', text: 'Use 2–60 characters.' });
    setBusy(true);
    const { error } = await authClient.updateUser({ name: trimmed });
    setBusy(false);
    setNotice(error ? { kind: 'err', text: errText(error, 'Couldn’t save your name.') } : { kind: 'ok', text: 'Name updated.' });
  };
  return (
    <Section title="Your name" description="Shown to teammates on reviews, members and activity.">
      <form onSubmit={save} className="ap-set__form">
        <Field label="Display name">
          <input className="ap-input ap-set__input" value={name} maxLength={60} onChange={(e) => { setName(e.target.value); setNotice(null); }} />
        </Field>
        <NoticeLine notice={notice} />
        <button type="submit" className="ap-btn ap-btn--primary ap-btn--sm" disabled={busy || name.trim() === user.name}>{busy ? 'Saving…' : 'Save'}</button>
      </form>
    </Section>
  );
}

function EmailSection({ user }: { user: SessionUser }) {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const next = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(next)) return setNotice({ kind: 'err', text: 'Enter a valid email address.' });
    if (next === user.email.toLowerCase()) return setNotice({ kind: 'err', text: 'That’s already your email.' });
    setBusy(true);
    const { error } = await authClient.changeEmail({ newEmail: next, callbackURL: '/app/settings?tab=profile' });
    setBusy(false);
    if (error) return setNotice({ kind: 'err', text: errText(error, 'Couldn’t start the email change.') });
    setEmail('');
    setNotice(
      user.emailVerified
        ? { kind: 'ok', text: `We sent a confirmation link to ${next}. Your email changes once you open it.` }
        : { kind: 'ok', text: `Email changed to ${next}. Verify it from the banner at the top.` },
    );
  };
  return (
    <Section title="Email address" description={<>You sign in with <strong>{user.email}</strong>{user.emailVerified ? ' (verified)' : ' (not verified yet)'}. Changing it needs a confirmation from the new address.</>}>
      <form onSubmit={save} className="ap-set__form">
        <Field label="New email">
          <input className="ap-input ap-set__input" type="email" placeholder="you@company.com" value={email} onChange={(e) => { setEmail(e.target.value); setNotice(null); }} />
        </Field>
        <NoticeLine notice={notice} />
        <button type="submit" className="ap-btn ap-btn--primary ap-btn--sm" disabled={busy || !email.trim()}>{busy ? 'Sending…' : 'Change email'}</button>
      </form>
    </Section>
  );
}

function PasswordSection({ hasPassword, loaded, email, onChanged }: { hasPassword: boolean; loaded: boolean; email: string; onChanged: () => void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [signOutOthers, setSignOutOthers] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  if (!loaded) return null;
  if (!hasPassword) {
    return (
      <Section title="Password" description="You sign in with GitHub, so there’s no password on this account yet.">
        <p className="ap-set__text">
          Want to sign in with your email too? Use <Link href={`/forgot-password`} className="ap-link">Forgot password</Link> with <strong>{email}</strong> to set one.
        </p>
      </Section>
    );
  }

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (next.length < 6) return setNotice({ kind: 'err', text: 'New password must be at least 6 characters.' });
    if (next !== confirm) return setNotice({ kind: 'err', text: 'New passwords don’t match.' });
    setBusy(true);
    const { error } = await authClient.changePassword({ currentPassword: current, newPassword: next, revokeOtherSessions: signOutOthers });
    setBusy(false);
    if (error) return setNotice({ kind: 'err', text: errText(error, 'Couldn’t change your password.') });
    setCurrent(''); setNext(''); setConfirm('');
    setNotice({ kind: 'ok', text: signOutOthers ? 'Password changed. Other devices were signed out.' : 'Password changed.' });
    onChanged();
  };
  return (
    <Section title="Password" description="Use at least 6 characters. A longer phrase is stronger.">
      <form onSubmit={save} className="ap-set__form">
        <Field label="Current password"><input className="ap-input ap-set__input" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} /></Field>
        <Field label="New password"><input className="ap-input ap-set__input" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} /></Field>
        <Field label="Confirm new password"><input className="ap-input ap-set__input" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} /></Field>
        <label className="ap-set__check"><input type="checkbox" checked={signOutOthers} onChange={(e) => setSignOutOthers(e.target.checked)} /> Sign out of other devices</label>
        <NoticeLine notice={notice} />
        <button type="submit" className="ap-btn ap-btn--primary ap-btn--sm" disabled={busy || !current || !next}>{busy ? 'Saving…' : 'Change password'}</button>
      </form>
    </Section>
  );
}

function DisconnectGitHub({ accountId, canDisconnect, onDone, notify }: { accountId: string; canDisconnect: boolean; onDone: () => void; notify: (m: string) => void }) {
  if (!canDisconnect) {
    return <small className="ap-muted ap-set__aside">GitHub is your only way to sign in. Set a password before disconnecting it.</small>;
  }
  return (
    <button type="button" className="ap-btn ap-btn--ghost ap-btn--sm"
      onClick={async () => {
        if (!window.confirm('Disconnect GitHub? You’ll sign in with your email and password.')) return;
        const { error } = await authClient.unlinkAccount({ accountId });
        if (error) return notify(errText(error, 'Couldn’t disconnect GitHub.'));
        notify('GitHub disconnected.');
        onDone();
      }}>
      Disconnect
    </button>
  );
}

function DeleteAccountSection({ hasPassword }: { hasPassword: boolean }) {
  const [open, setOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  const remove = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    const { error } = await authClient.deleteUser(hasPassword ? { password } : {});
    setBusy(false);
    if (error) {
      const fresh = /fresh|session.*(expired|old)/i.test(error.message ?? '');
      return setNotice({
        kind: 'err',
        text: fresh ? 'For safety, sign out and sign in again, then delete your account within a day.' : errText(error, 'Couldn’t delete your account.'),
      });
    }
    window.location.assign('/?deleted=1');
  };

  return (
    <Section danger title="Delete account" description="Removes your account, your personal workspace and its reviews. Reviews you ran in team workspaces stay with the team. This can’t be undone.">
      {!open ? (
        <button type="button" className="ap-btn ap-btn--ghost ap-btn--sm ap-members__danger-btn" onClick={() => setOpen(true)}>
          <Trash2 size={15} /> Delete my account
        </button>
      ) : (
        <form onSubmit={remove} className="ap-set__form">
          {hasPassword && (
            <Field label="Your password"><input className="ap-input ap-set__input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
          )}
          <Field label='Type "DELETE" to confirm'>
            <input className="ap-input ap-set__input" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} />
          </Field>
          <NoticeLine notice={notice} />
          <div className="ap-set__actions">
            <button type="button" className="ap-btn ap-btn--ghost ap-btn--sm" onClick={() => { setOpen(false); setNotice(null); }}>Cancel</button>
            <button type="submit" className="ap-btn ap-btn--ghost ap-btn--sm ap-members__danger-btn" disabled={busy || confirmText !== 'DELETE' || (hasPassword && !password)}>
              <Trash2 size={15} /> {busy ? 'Deleting…' : 'Delete permanently'}
            </button>
          </div>
        </form>
      )}
    </Section>
  );
}

export default ProfileTab;
