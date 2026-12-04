'use client';

import { useCallback, useRef, useState, type FormEvent } from 'react';
import { Check, ChevronDown, Plus, Users } from 'lucide-react';
import Link from 'next/link';
import { authClient } from '@/lib/auth-client';
import { useClickOutside } from './useClickOutside';

type OrgLike = { id: string; name: string; metadata?: unknown };

/** Personal workspaces carry { personal: true } in metadata (string or parsed object). */
export function isPersonalOrg(org: OrgLike | null | undefined): boolean {
  if (!org?.metadata) return false;
  if (typeof org.metadata === 'string') {
    try { return Boolean(JSON.parse(org.metadata).personal); } catch { return false; }
  }
  return Boolean((org.metadata as { personal?: boolean }).personal);
}

const letter = (name: string) => (name.trim()[0] || 'W').toUpperCase();

const slugify = (name: string) =>
  `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'team'}-${Math.random().toString(36).slice(2, 7)}`;

export function WorkspaceSwitcher({ notify }: { notify: (msg: string) => void }) {
  const { data: orgs } = authClient.useListOrganizations();
  const { data: active } = authClient.useActiveOrganization();
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => { setOpen(false); setCreating(false); setError(''); }, []);
  useClickOutside(ref, close, open);

  // Reload so every page (reviews, history, stats) refetches for the new workspace.
  const switchTo = async (organizationId: string) => {
    if (organizationId === active?.id) return close();
    setBusy(true);
    const { error: err } = await authClient.organization.setActive({ organizationId });
    if (err) { setBusy(false); return notify(err.message || 'Couldn’t switch workspace.'); }
    window.location.assign('/app');
  };

  const create = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 2) return setError('Give the workspace a name (2+ characters).');
    setBusy(true);
    setError('');
    const { data, error: err } = await authClient.organization.create({ name: trimmed, slug: slugify(trimmed) });
    if (err || !data) {
      setBusy(false);
      return setError(err?.message || 'Couldn’t create the workspace.');
    }
    await authClient.organization.setActive({ organizationId: data.id });
    window.location.assign('/app/members?created=1');
  };

  // Same fallback as the server (lib/workspace.ts): no active workspace → personal.
  const current = active ?? orgs?.find(isPersonalOrg) ?? orgs?.[0] ?? null;
  const label = current?.name ?? 'Loading…';

  return (
    <div className="ap-ws" ref={ref}>
      <button type="button" className="ap-ws__btn" aria-expanded={open} onClick={() => setOpen((v) => !v)} disabled={busy}>
        <span className="ap-ws__avatar">{letter(label)}</span>
        <span className="ap-ws__text">
          <strong>{label}</strong>
          <small>{current && !isPersonalOrg(current) ? 'Team · Free Plan' : 'Personal · Free Plan'}</small>
        </span>
        <ChevronDown size={16} className={`ap-chev ${open ? 'is-up' : ''}`} />
      </button>

      {open && (
        <div className="ap-menu ap-menu--ws">
          <p className="ap-ws__group">Workspaces</p>
          {(orgs ?? []).map((o) => (
            <button key={o.id} type="button" className="ap-menu__item" onClick={() => switchTo(o.id)} disabled={busy}>
              <span className="ap-ws__avatar ap-ws__avatar--sm">{letter(o.name)}</span>
              <span className="ap-ws__name">{o.name}</span>
              {isPersonalOrg(o) && <span className="ap-ws__tag">Personal</span>}
              {o.id === current?.id && <Check size={14} className="ap-menu__check" />}
            </button>
          ))}

          {current && !isPersonalOrg(current) && (
            <Link href="/app/members" className="ap-menu__item" onClick={close}>
              <Users size={15} /> Members &amp; invites
            </Link>
          )}

          {creating ? (
            <form className="ap-ws__create" onSubmit={create}>
              <input
                className="ap-input"
                autoFocus
                placeholder="Team name, e.g. Acme Engineering"
                value={name}
                maxLength={60}
                onChange={(e) => setName(e.target.value)}
              />
              {error && <p className="ap-ws__error">{error}</p>}
              <div className="ap-ws__create-row">
                <button type="button" className="ap-btn ap-btn--ghost ap-btn--xs" onClick={() => setCreating(false)}>Cancel</button>
                <button type="submit" className="ap-btn ap-btn--primary ap-btn--xs" disabled={busy}>{busy ? 'Creating…' : 'Create'}</button>
              </div>
            </form>
          ) : (
            <button type="button" className="ap-menu__item" onClick={() => setCreating(true)}>
              <Plus size={15} /> Create team workspace
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default WorkspaceSwitcher;
