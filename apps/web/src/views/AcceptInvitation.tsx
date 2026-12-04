'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Check, MailCheck } from 'lucide-react';
import AuthLayout from '../layouts/AuthLayout';
import { FormError } from '../components/auth/FormError';
import { authClient } from '@/lib/auth-client';
import { useAuth } from '@/context/AuthContext';

interface InviteInfo { organizationName: string; inviterEmail: string; role: string; email: string; status: string }

/** Opened from the invite email. Middleware makes sure the visitor is signed in first. */
export const AcceptInvitation = ({ id }: { id: string }) => {
  const { user, loading: authLoading } = useAuth();
  const [invite, setInvite] = useState<InviteInfo | null>(null);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [resent, setResent] = useState(false);

  useEffect(() => {
    authClient.organization.getInvitation({ query: { id } }).then(({ data, error: err }) => {
      if (err || !data) return setLoadError(err?.message || 'This invitation doesn’t exist or isn’t for this account.');
      setInvite(data as unknown as InviteInfo);
    });
  }, [id]);

  const accept = async () => {
    setBusy(true);
    setError('');
    const { data, error: err } = await authClient.organization.acceptInvitation({ invitationId: id });
    if (err || !data) {
      setBusy(false);
      return setError(err?.message || 'Couldn’t accept the invitation.');
    }
    await authClient.organization.setActive({ organizationId: data.member.organizationId });
    window.location.assign('/app');
  };

  const decline = async () => {
    setBusy(true);
    await authClient.organization.rejectInvitation({ invitationId: id });
    window.location.assign('/app');
  };

  const resend = async () => {
    if (!user) return;
    await authClient.sendVerificationEmail({ email: user.email, callbackURL: `/accept-invitation/${id}` });
    setResent(true);
  };

  if (loadError) {
    return (
      <AuthLayout title="Invitation not available" subtitle={loadError}>
        <p className="auth-note auth-note--muted">
          Invitations are tied to one email address{user ? <> — you’re signed in as <strong>{user.email}</strong></> : null}. Ask the person who invited you to send a new one, or sign in with the invited email.
        </p>
        <p className="auth__switch"><Link href="/app">Go to your dashboard</Link></p>
      </AuthLayout>
    );
  }

  if (!invite || authLoading) return <AuthLayout title="Loading invitation…" subtitle=""><span /></AuthLayout>;

  const unverified = user && !user.emailVerified;
  const role = invite.role === 'admin' ? 'an admin' : 'a member';

  return (
    <AuthLayout title={`Join ${invite.organizationName}`} subtitle={`${invite.inviterEmail} invited you to join as ${role}.`}>
      <FormError message={error} />
      {invite.status !== 'pending' ? (
        <p className="auth-note auth-note--muted">This invitation was already {invite.status}.</p>
      ) : unverified ? (
        <div className="auth-note auth-note--muted">
          <MailCheck size={18} style={{ verticalAlign: 'middle', marginRight: 6 }} />
          Verify your email (<strong>{user.email}</strong>) before joining a team.{' '}
          {resent ? 'Link sent — open it and you’ll come back here.' : <button type="button" className="auth-form__link auth-linkbtn" onClick={resend}>Send verification link</button>}
        </div>
      ) : (
        <div className="auth-form">
          <button type="button" className="btn btn-primary auth-form__submit" onClick={accept} disabled={busy}>
            <Check size={18} /> {busy ? 'Joining…' : 'Accept and join'}
          </button>
          <button type="button" className="auth-social__btn" onClick={decline} disabled={busy}>Decline</button>
        </div>
      )}
      <p className="auth__switch">Signed in as {user?.email}. <Link href="/app">Not now</Link></p>
    </AuthLayout>
  );
};

export default AcceptInvitation;
