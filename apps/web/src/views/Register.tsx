'use client';

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import AuthLayout from '../layouts/AuthLayout';
import { RegisterForm } from '../components/auth/RegisterForm';

export const Register = () => {
  const router = useRouter();

  return (
    <AuthLayout title="Create your account" subtitle="Start getting AI-powered code reviews for free.">
      <RegisterForm onSuccess={() => router.push('/app')} />
      <p className="auth__switch">
        Already have an account? <Link href="/login">Sign in</Link>
      </p>
    </AuthLayout>
  );
};

export default Register;
