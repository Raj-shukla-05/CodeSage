'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Mail, Send, Trash2, LogOut, Users, X, Link2, Check } from 'lucide-react';
import AppShell from '../layouts/AppShell';
import { authClient } from '@/lib/auth-client';
import { isPersonalOrg } from '../components/app/WorkspaceSwitcher';
import { initials } from '../components/app/Sidebar';
import type { SessionUser } from '@/types';

type Role = 'owner' | 'admin' | 'member';
interface MemberRow { id: string; role: string; userId: string; user: { name: string; email: string } }
interface InviteRow { id: string; email: string; role: string | null; status: string; expiresAt: string | Date }
interface FullOrg { id: string; name: string; metadata?: unknown; members: MemberRow[]; invitations: InviteRow[] }

const ROLE_HELP: Record<Role, string> = {
  owner: 'Full control, including deleting the workspace',
  admin: 'Can invite and remove people',
  member: 'Can run and view reviews',
};

function MembersBody({ user, notify }: { user: SessionUser | null; notify: (m: string) => void }) {
  const [org, setOrg] = useState<FullOrg | null>(null);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'member' | 'admin'>('member');
  const [inviting, setInviting] = useState(false);
  const [inviteError, setInviteError] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Same link as in the invite email, for sharing when the email doesn't arrive.
  const copyInviteLink = async (inviteId: string) => {
    const url = `${window.location.origin}/accept-invitation/${inviteId}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(inviteId);
      notify('Invite link copied. It only works for the invited email.');
      setTimeout(() => setCopiedId((c) => (c === inviteId ? null : c)), 2000);
    } catch {
      window.prompt('Copy this invite link:', url);
    }
  };

  const load = useCallback(async () => {
    const { data } = await authClient.organization.getFullOrganization();
    setOrg((data as unknown as FullOrg) ?? null);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
    if (new URLSearchParams(window.location.search).get('created')) notify('Workspace created. Invite your team below.');
  }, [load, notify]);

  if (loading) return <div className="ap-card ap-members__empty">Loading…</div>;
  if (!org) return <div className="ap-card ap-members__empty">Couldn’t load this workspace.</div>;

  const personal = isPersonalOrg(org);
  const me = org.members.find((m) => m.userId === user?.id);
  const myRole = (me?.role ?? 'member') as Role;
  const canManage = myRole === 'owner' || myRole === 'admin';
  const pending = org.invitations.filter((i) => i.status === 'pending');

  const act = async (fn: () => Promise<{ error: { message?: string } | null }>, ok: string) => {
    const { error } = await fn();
    if (error) return notify(error.message || 'Something went wrong.');
    notify(ok);
    load();
  };

  const invite = async (e: FormEvent) => {
    e.preventDefault();
    setInviteError('');
    if (!/^\S+@\S+\.\S+$/.test(email)) return setInviteError('Enter a valid email address.');
    setInviting(true);
    const { error } = await authClient.organization.inviteMember({ email: email.trim(), role });
    setInviting(false);
    if (error) {
      const msg = /already a member/i.test(error.message ?? '')
        ? `${email.trim()} is already in this workspace.`
        : /already invited/i.test(error.message ?? '')
          ? `${email.trim()} already has a pending invite.`
          : error.message || 'Couldn’t send the invite.';
      return setInviteError(msg);
    }
    notify(`Invite sent to ${email.trim()}.`);
    setEmail('');
    load();
  };

  if (personal) {
    return (
      <div className="ap-card ap-members__empty">
        <Users size={28} className="ap-gold" />
        <h2>This is your personal workspace</h2>
        <p>It’s just for you. To work with teammates, create a team workspace from the workspace menu at the top of the sidebar, then invite people here.</p>
      </div>
    );
  }

  return (
    <>
      {canManage && (
        <form className="ap-card ap-members__invite" onSubmit={invite}>
          <div className="ap-panel-title"><div><h2>Invite a teammate</h2><p>They’ll get an email with a link to join. Invites expire after 7 days.</p></div></div>
          <div className="ap-members__invite-row">
            <label className="ap-search ap-members__email">
              <Mail size={16} className="ap-muted" />
              <input type="email" placeholder="teammate@company.com" value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            <select className="ap-input ap-members__role" value={role} onChange={(e) => setRole(e.target.value as 'member' | 'admin')}>
              <option value="member">Member</option>
              <option value="admin">Admin</option>
            </select>
            <button type="submit" className="ap-btn ap-btn--primary ap-btn--md" disabled={inviting}>
              <Send size={15} /> {inviting ? 'Sending…' : 'Send invite'}
            </button>
          </div>
          {inviteError && <p className="ap-ws__error">{inviteError}</p>}
        </form>
      )}

      <div className="ap-card">
        <div className="ap-repos__head"><div className="ap-panel-title"><div><h2>Members</h2><p>{org.members.length} {org.members.length === 1 ? 'person' : 'people'} in {org.name}</p></div></div></div>
        <div className="ap-table-wrap">
          <table className="ap-table">
            <thead><tr><th>Name</th><th>Role</th><th></th></tr></thead>
            <tbody>
              {org.members.map((m) => {
                const isMe = m.userId === user?.id;
                // Owners can change anyone but other owners; admins can change members only.
                const editable = !isMe && m.role !== 'owner' && (myRole === 'owner' || (myRole === 'admin' && m.role === 'member'));
                return (
                  <tr key={m.id}>
                    <td>
                      <div className="ap-members__who">
                        <span className="ap-avatar ap-avatar--sm">{initials(m.user.name)}</span>
                        <span><strong>{m.user.name}{isMe && ' (you)'}</strong><small>{m.user.email}</small></span>
                      </div>
                    </td>
                    <td>
                      {editable ? (
                        <select className="ap-input ap-members__role" value={m.role}
                          onChange={(e) => act(() => authClient.organization.updateMemberRole({ memberId: m.id, role: e.target.value as Role }), 'Role updated.')}>
                          <option value="member">Member</option>
                          <option value="admin">Admin</option>
                        </select>
                      ) : (
                        <span className="ap-members__role-label" title={ROLE_HELP[m.role as Role]}>{m.role[0].toUpperCase() + m.role.slice(1)}</span>
                      )}
                    </td>
                    <td>
                      {editable && (
                        <button type="button" className="ap-icon-btn ap-icon-btn--sm" aria-label={`Remove ${m.user.name}`}
                          onClick={() => window.confirm(`Remove ${m.user.name} from ${org.name}?`) &&
                            act(() => authClient.organization.removeMember({ memberIdOrEmail: m.id }), `${m.user.name} removed.`)}>
                          <Trash2 size={15} />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {canManage && pending.length > 0 && (
        <div className="ap-card">
          <div className="ap-repos__head"><div className="ap-panel-title"><div><h2>Pending invites</h2><p>Waiting for them to accept</p></div></div></div>
          <div className="ap-table-wrap">
            <table className="ap-table">
              <thead><tr><th>Email</th><th>Role</th><th>Expires</th><th></th></tr></thead>
              <tbody>
                {pending.map((i) => (
                  <tr key={i.id}>
                    <td>{i.email}</td>
                    <td>{i.role ?? 'member'}</td>
                    <td>{new Date(i.expiresAt).toLocaleDateString()}</td>
                    <td className="ap-members__actions-cell">
                      <div className="ap-members__actions">
                        <button type="button" className="ap-btn ap-btn--ghost ap-btn--xs" onClick={() => copyInviteLink(i.id)}>
                          {copiedId === i.id ? <><Check size={14} /> Copied</> : <><Link2 size={14} /> Copy link</>}
                        </button>
                        <button type="button" className="ap-icon-btn ap-icon-btn--sm" aria-label={`Cancel invite for ${i.email}`}
                          onClick={() => act(() => authClient.organization.cancelInvitation({ invitationId: i.id }), 'Invite canceled.')}>
                          <X size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="ap-card ap-members__danger">
        {myRole === 'owner' ? (
          <>
            <div><h2>Delete workspace</h2><p>Removes {org.name}, its members and all its reviews. This can’t be undone.</p></div>
            <button type="button" className="ap-btn ap-btn--ghost ap-btn--sm ap-members__danger-btn"
              onClick={async () => {
                if (window.prompt(`Type the workspace name to delete it:\n${org.name}`) !== org.name) return;
                const { error } = await authClient.organization.delete({ organizationId: org.id });
                if (error) return notify(error.message || 'Couldn’t delete the workspace.');
                window.location.assign('/app');
              }}>
              <Trash2 size={15} /> Delete workspace
            </button>
          </>
        ) : (
          <>
            <div><h2>Leave workspace</h2><p>You’ll lose access to {org.name} and its reviews.</p></div>
            <button type="button" className="ap-btn ap-btn--ghost ap-btn--sm ap-members__danger-btn"
              onClick={async () => {
                if (!window.confirm(`Leave ${org.name}?`)) return;
                const { error } = await authClient.organization.leave({ organizationId: org.id });
                if (error) return notify(error.message || 'Couldn’t leave the workspace.');
                window.location.assign('/app');
              }}>
              <LogOut size={15} /> Leave
            </button>
          </>
        )}
      </div>
    </>
  );
}

export const Members = () => (
  <AppShell page="Members">
    {({ user, notify }) => (
      <div className="ap-members">
        <div className="ap-welcome"><h1>Members</h1><p>Who can see and run reviews in this workspace.</p></div>
        <MembersBody user={user} notify={notify} />
      </div>
    )}
  </AppShell>
);

export default Members;
