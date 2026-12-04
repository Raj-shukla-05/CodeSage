'use client';

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import AuthLayout from '../layouts/AuthLayout';
import { GitHubButton } from '../components/auth/GitHubButton';
import { RegisterForm } from '../components/auth/RegisterForm';
import { safeNext } from '../lib/safeNext';

export const Register = () => {
  const router = useRouter();

  return (
    <AuthLayout title="Create your account" subtitle="Start getting AI-powered code reviews for free.">
      <GitHubButton />
      <RegisterForm onSuccess={() => router.push(safeNext(window.location.search))} />
      <p className="auth__switch">
        Already have an account? <Link href="/login">Sign in</Link>
      </p>
    </AuthLayout>
  );
};

export default Register;
