'use client';

import { useEffect, useState } from 'react';
import { MailCheck } from 'lucide-react';
import { authClient } from '@/lib/auth-client';
import type { SessionUser } from '@/types';

/**
 * Shown across the app until the user verifies their email.
 * AI reviews are blocked server-side until then.
 */
export function VerifyEmailBanner({ user }: { user: SessionUser | null }) {
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [expired, setExpired] = useState(false);

  // A used or expired link sends people back with ?error=… (e.g. TOKEN_EXPIRED).
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('error')) setExpired(true);
  }, []);

  if (!user || user.emailVerified) return null;

  const resend = async () => {
    setState('sending');
    const { error } = await authClient.sendVerificationEmail({ email: user.email, callbackURL: '/app?verified=1' });
    setState(error ? 'error' : 'sent');
  };

  return (
    <div className="ap-verify" role="status">
      <MailCheck size={20} className="ap-gold" />
      <div className="ap-verify__text">
        <strong>{expired ? 'That verification link has expired or was already used.' : 'Verify your email to start running reviews.'}</strong>
        <span>
          {state === 'sent'
            ? `New link sent to ${user.email}. It works for 24 hours.`
            : state === 'error'
              ? 'Couldn’t send the email. Please wait a minute and try again.'
              : `We sent a link to ${user.email}. Not there? Check spam or send a new one.`}
        </span>
      </div>
      <button type="button" className="ap-btn ap-btn--ghost ap-btn--sm" onClick={resend} disabled={state === 'sending' || state === 'sent'}>
        {state === 'sending' ? 'Sending…' : state === 'sent' ? 'Sent' : 'Resend link'}
      </button>
    </div>
  );
}

export default VerifyEmailBanner;
