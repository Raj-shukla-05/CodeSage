'use client';

import { useState, type FormEvent } from 'react';
import { User, Mail, Lock, UserPlus } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { Button } from '../common/Button';
import { TextField } from './TextField';
import { FormError } from './FormError';

export function RegisterForm({ onSuccess }: { onSuccess?: () => void }) {
  const { register } = useAuth();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!name || !email || !password || !confirm) return setError('Please fill in every field.');
    if (password.length < 6) return setError('Password must be at least 6 characters.');
    if (password !== confirm) return setError('Passwords don’t match.');

    setLoading(true);
    try {
      await register(name, email, password);
      onSuccess?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t create your account. Try a different email.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="auth-form" noValidate>
      <FormError message={error} />
      <TextField label="Full name" icon={User} autoComplete="name" placeholder="Jane Doe"
        value={name} onChange={(e) => setName(e.target.value)} required />
      <TextField label="Email" icon={Mail} type="email" autoComplete="email" placeholder="name@domain.com"
        value={email} onChange={(e) => setEmail(e.target.value)} required />
      <TextField label="Password (min 6 characters)" icon={Lock} type="password" autoComplete="new-password" placeholder="••••••••"
        value={password} onChange={(e) => setPassword(e.target.value)} required />
      <TextField label="Confirm password" icon={Lock} type="password" autoComplete="new-password" placeholder="••••••••"
        value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
      <Button type="submit" loading={loading} icon={UserPlus} className="auth-form__submit">Create account</Button>
    </form>
  );
}
