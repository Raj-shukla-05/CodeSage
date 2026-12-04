'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Lock, KeyRound } from 'lucide-react';
import AuthLayout from '../layouts/AuthLayout';
import { Button } from '../components/common/Button';
import { TextField } from '../components/auth/TextField';
import { FormError } from '../components/auth/FormError';
import { authClient } from '@/lib/auth-client';

export const ResetPassword = () => {
  const router = useRouter();
  // undefined = not read yet, null = missing/invalid link
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // The emailed link goes through /api/auth/reset-password/<token>, which
  // redirects here with ?token=… or ?error=INVALID_TOKEN.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setToken(params.get('error') ? null : params.get('token'));
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (password.length < 6) return setError('Password must be at least 6 characters.');
    if (password !== confirm) return setError('Passwords don’t match.');
    setLoading(true);
    const { error: err } = await authClient.resetPassword({ newPassword: password, token: token! });
    setLoading(false);
    if (err) return setError(err.message || 'This reset link is invalid or has expired. Request a new one.');
    router.push('/login?reset=1');
  };

  if (token === null) {
    return (
      <AuthLayout title="Link expired" subtitle="This password reset link is invalid, expired or already used.">
        <Link href="/forgot-password" className="btn btn-primary auth-form__submit">Request a new link</Link>
        <p className="auth__switch"><Link href="/login">Back to sign in</Link></p>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Choose a new password" subtitle="You’ll be signed out on other devices after changing it.">
      <form onSubmit={handleSubmit} className="auth-form" noValidate>
        <FormError message={error} />
        <TextField label="New password" icon={Lock} type="password" autoComplete="new-password" placeholder="••••••••"
          value={password} onChange={(e) => setPassword(e.target.value)} required />
        <TextField label="Confirm new password" icon={Lock} type="password" autoComplete="new-password" placeholder="••••••••"
          value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
        <Button type="submit" loading={loading} disabled={!token} icon={KeyRound} className="auth-form__submit">Update password</Button>
      </form>
      <p className="auth__switch"><Link href="/login">Back to sign in</Link></p>
    </AuthLayout>
  );
};

export default ResetPassword;
