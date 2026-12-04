'use client';

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import AuthLayout from '../layouts/AuthLayout';
import { GitHubButton } from '../components/auth/GitHubButton';
import { LoginForm } from '../components/auth/LoginForm';
import { safeNext } from '../lib/safeNext';

export const Login = () => {
  const router = useRouter();

  return (
    <AuthLayout title="Welcome back" subtitle="Sign in to continue reviewing your code.">
      <GitHubButton />
      <LoginForm onSuccess={() => router.push(safeNext(window.location.search))} />
      <p className="auth__switch">
        Don’t have an account? <Link href="/register">Create one free</Link>
      </p>
    </AuthLayout>
  );
};

export default Login;
