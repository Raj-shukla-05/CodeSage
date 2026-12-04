'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { Mail, Lock, LogIn } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { Button } from '../common/Button';
import { TextField } from './TextField';
import { FormError } from './FormError';

export function LoginForm({ onSuccess }: { onSuccess?: () => void }) {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState('');

  // Arriving from a completed password reset.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('reset')) setNotice('Password updated. Sign in with your new password.');
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!email || !password) {
      setError('Enter your email and password.');
      return;
    }
    setLoading(true);
    try {
      await login(email, password);
      onSuccess?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed. Check your email and password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="auth-form" noValidate>
      {notice && !error && <div className="auth-note" role="status">{notice}</div>}
      <FormError message={error} />
      <TextField label="Email" icon={Mail} type="email" autoComplete="email" placeholder="name@domain.com"
        value={email} onChange={(e) => setEmail(e.target.value)} required />
      <TextField label="Password" icon={Lock} type="password" autoComplete="current-password" placeholder="••••••••"
        value={password} onChange={(e) => setPassword(e.target.value)} required />
      <div className="auth-form__row">
        <Link href="/forgot-password" className="auth-form__link">Forgot password?</Link>
      </div>
      <Button type="submit" loading={loading} icon={LogIn} className="auth-form__submit">Sign in</Button>
    </form>
  );
}
