'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowRight, Crown, LogOut, Trash2, Users } from 'lucide-react';
import { authClient } from '@/lib/auth-client';
import { isPersonalOrg } from '../app/WorkspaceSwitcher';
import type { SessionUser } from '@/types';
import { Field, NoticeLine, Section, errText, type Notice } from './ui';

type Role = 'owner' | 'admin' | 'member';
interface MemberRow { id: string; role: string; userId: string; user: { name: string; email: string } }
interface FullOrg { id: string; name: string; metadata?: unknown; members: MemberRow[] }

export function WorkspaceTab({ user, notify }: { user: SessionUser | null; notify: (m: string) => void }) {
  const [org, setOrg] = useState<FullOrg | null | undefined>(undefined);

  const load = useCallback(async () => {
    const { data } = await authClient.organization.getFullOrganization();
    setOrg((data as unknown as FullOrg) ?? null);
  }, []);
  useEffect(() => { load(); }, [load]);

  if (org === undefined) return <div className="ap-card ap-members__empty">Loading…</div>;
  if (!org) return <div className="ap-card ap-members__empty">Couldn’t load this workspace.</div>;

  const personal = isPersonalOrg(org);
  const me = org.members.find((m) => m.userId === user?.id);
  const role = (me?.role ?? 'member') as Role;
  const canManage = role === 'owner' || role === 'admin';

  return (
    <div className="ap-set-list">
      <RenameSection org={org} canEdit={canManage} onSaved={load} />

      {!personal && (
        <Section title="Members" description={`${org.members.length} ${org.members.length === 1 ? 'person' : 'people'} in this workspace. You’re ${role === 'admin' ? 'an admin' : `the ${role}`}.`}>
          <Link href="/app/members" className="ap-btn ap-btn--ghost ap-btn--sm"><Users size={15} /> Manage members &amp; invites <ArrowRight size={14} /></Link>
        </Section>
      )}

      {!personal && role === 'owner' && <TransferSection org={org} me={me!} notify={notify} onDone={load} />}

      {personal ? (
        <Section title="Personal workspace" description="This workspace is just for you. It can’t be shared or deleted, but you can rename it. To work with others, create a team workspace from the workspace menu in the sidebar." >
          <span />
        </Section>
      ) : role === 'owner' ? (
        <Section danger title="Delete workspace" description={`Removes ${org.name}, its members and all its reviews. This can’t be undone.`}>
          <button type="button" className="ap-btn ap-btn--ghost ap-btn--sm ap-members__danger-btn"
            onClick={async () => {
              if (window.prompt(`Type the workspace name to delete it:\n${org.name}`) !== org.name) return;
              const { error } = await authClient.organization.delete({ organizationId: org.id });
              if (error) return notify(errText(error, 'Couldn’t delete the workspace.'));
              window.location.assign('/app');
            }}>
            <Trash2 size={15} /> Delete workspace
          </button>
        </Section>
      ) : (
        <Section danger title="Leave workspace" description={`You’ll lose access to ${org.name} and its reviews. Your past reviews stay with the team.`}>
          <button type="button" className="ap-btn ap-btn--ghost ap-btn--sm ap-members__danger-btn"
            onClick={async () => {
              if (!window.confirm(`Leave ${org.name}?`)) return;
              const { error } = await authClient.organization.leave({ organizationId: org.id });
              if (error) return notify(errText(error, 'Couldn’t leave the workspace.'));
              window.location.assign('/app');
            }}>
            <LogOut size={15} /> Leave workspace
          </button>
        </Section>
      )}
    </div>
  );
}

function RenameSection({ org, canEdit, onSaved }: { org: FullOrg; canEdit: boolean; onSaved: () => void }) {
  const [name, setName] = useState(org.name);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 2 || trimmed.length > 60) return setNotice({ kind: 'err', text: 'Use 2–60 characters.' });
    setBusy(true);
    const { error } = await authClient.organization.update({ organizationId: org.id, data: { name: trimmed } });
    setBusy(false);
    if (error) return setNotice({ kind: 'err', text: errText(error, 'Couldn’t rename the workspace.') });
    setNotice({ kind: 'ok', text: 'Workspace renamed.' });
    onSaved();
  };
  return (
    <Section title="Workspace name" description={canEdit ? 'Shown in the sidebar and in invitations.' : 'Only owners and admins can rename the workspace.'}>
      <form onSubmit={save} className="ap-set__form">
        <Field label="Name">
          <input className="ap-input ap-set__input" value={name} maxLength={60} disabled={!canEdit} onChange={(e) => { setName(e.target.value); setNotice(null); }} />
        </Field>
        <NoticeLine notice={notice} />
        {canEdit && <button type="submit" className="ap-btn ap-btn--primary ap-btn--sm" disabled={busy || name.trim() === org.name}>{busy ? 'Saving…' : 'Save'}</button>}
      </form>
    </Section>
  );
}

function TransferSection({ org, me, notify, onDone }: { org: FullOrg; me: MemberRow; notify: (m: string) => void; onDone: () => void }) {
  const candidates = org.members.filter((m) => m.id !== me.id);
  const [target, setTarget] = useState('');
  const [busy, setBusy] = useState(false);

  if (candidates.length === 0) {
    return (
      <Section title="Transfer ownership" description="Invite someone first. You can then make them the owner.">
        <span />
      </Section>
    );
  }

  const transfer = async () => {
    const t = candidates.find((m) => m.id === target);
    if (!t || !window.confirm(`Make ${t.user.name} the owner of ${org.name}? You’ll become an admin.`)) return;
    setBusy(true);
    // Promote first, then step down, so the workspace always has an owner.
    const promote = await authClient.organization.updateMemberRole({ organizationId: org.id, memberId: t.id, role: 'owner' });
    if (promote.error) {
      setBusy(false);
      return notify(errText(promote.error, 'Couldn’t transfer ownership.'));
    }
    const demote = await authClient.organization.updateMemberRole({ organizationId: org.id, memberId: me.id, role: 'admin' });
    setBusy(false);
    notify(demote.error ? `${t.user.name} is now an owner (you’re still one too).` : `${t.user.name} is now the owner.`);
    onDone();
  };

  return (
    <Section title="Transfer ownership" description="Hand the workspace to another member. You stay on as an admin. Needed before you can delete your account.">
      <div className="ap-set__form">
        <Field label="New owner">
          <select className="ap-input ap-set__input" value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="">Choose a member…</option>
            {candidates.map((m) => <option key={m.id} value={m.id}>{m.user.name} ({m.user.email})</option>)}
          </select>
        </Field>
        <button type="button" className="ap-btn ap-btn--ghost ap-btn--sm" disabled={!target || busy} onClick={transfer}>
          <Crown size={15} /> {busy ? 'Transferring…' : 'Transfer ownership'}
        </button>
      </div>
    </Section>
  );
}

export default WorkspaceTab;
