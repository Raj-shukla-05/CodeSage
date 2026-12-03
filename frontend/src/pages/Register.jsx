import React from 'react';
import { useNavigate, Link } from 'react-router-dom';
import AuthLayout from '../layouts/AuthLayout';
import RegisterForm from '../components/auth/RegisterForm';

export const Register = () => {
  const navigate = useNavigate();

  return (
    <AuthLayout title="Create your account" subtitle="Start getting AI-powered code reviews for free.">
      <RegisterForm onSuccess={() => navigate('/app')} />
      <p className="auth__switch">
        Already have an account? <Link to="/login">Sign in</Link>
      </p>
    </AuthLayout>
  );
};

export default Register;
