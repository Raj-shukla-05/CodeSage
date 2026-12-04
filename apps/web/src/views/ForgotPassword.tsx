'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { Mail, Send } from 'lucide-react';
import AuthLayout from '../layouts/AuthLayout';
import { Button } from '../components/common/Button';
import { TextField } from '../components/auth/TextField';
import { FormError } from '../components/auth/FormError';
import { authClient } from '@/lib/auth-client';

export const ForgotPassword = () => {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!/^\S+@\S+\.\S+$/.test(email)) return setError('Enter the email you signed up with.');
    setLoading(true);
    const { error: err } = await authClient.requestPasswordReset({ email, redirectTo: '/reset-password' });
    setLoading(false);
    if (err) return setError(err.message || 'Couldn’t send the reset email. Please try again in a minute.');
    // Same message whether or not the account exists, so this page can't be used to check emails.
    setSent(true);
  };

  return (
    <AuthLayout title="Forgot your password?" subtitle="Enter your email and we’ll send you a link to choose a new one.">
      {sent ? (
        <div className="auth-note" role="status">
          If an account exists for <strong>{email}</strong>, a reset link is on its way. It works for 1 hour. Check your spam folder if it doesn’t arrive.
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="auth-form" noValidate>
          <FormError message={error} />
          <TextField label="Email" icon={Mail} type="email" autoComplete="email" placeholder="name@domain.com"
            value={email} onChange={(e) => setEmail(e.target.value)} required />
          <Button type="submit" loading={loading} icon={Send} className="auth-form__submit">Send reset link</Button>
        </form>
      )}
      <p className="auth__switch">
        Remembered it? <Link href="/login">Back to sign in</Link>
      </p>
    </AuthLayout>
  );
};

export default ForgotPassword;
