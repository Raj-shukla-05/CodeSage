'use client';

import { useEffect, useState } from 'react';
import { authClient } from '@/lib/auth-client';
import { safeNext } from '@/lib/safeNext';
import { FormError } from './FormError';

const GitHubMark = () => (
  <svg width="18" height="18" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
    <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
  </svg>
);

/** "Continue with GitHub" — sends the user to GitHub, then back to ?next= (or /app). */
export function GitHubButton() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Better Auth sends people back to /login?error=… if GitHub sign-in fails or is cancelled.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('error')) {
      setError('GitHub sign-in didn’t complete. Please try again.');
    }
  }, []);

  const handleClick = async () => {
    setError('');
    setLoading(true);
    const { error: err } = await authClient.signIn.social({
      provider: 'github',
      callbackURL: safeNext(window.location.search),
      errorCallbackURL: '/login?error=github',
    });
    // On success the browser is already navigating to GitHub.
    if (err) {
      setError(err.message || 'Could not start GitHub sign-in.');
      setLoading(false);
    }
  };

  return (
    <div className="auth-social">
      <FormError message={error} />
      <button type="button" className="auth-social__btn" onClick={handleClick} disabled={loading}>
        <GitHubMark />
        {loading ? 'Redirecting to GitHub…' : 'Continue with GitHub'}
      </button>
      <div className="auth-social__divider"><span>or use email</span></div>
    </div>
  );
}

export default GitHubButton;
