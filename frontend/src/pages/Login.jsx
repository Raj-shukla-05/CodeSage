import React from 'react';
import { useNavigate, Link } from 'react-router-dom';
import AuthLayout from '../layouts/AuthLayout';
import LoginForm from '../components/auth/LoginForm';

export const Login = () => {
  const navigate = useNavigate();

  return (
    <AuthLayout title="Welcome back" subtitle="Sign in to continue reviewing your code.">
      <LoginForm onSuccess={() => navigate('/app')} />
      <p className="auth__switch">
        Don’t have an account? <Link to="/register">Create one free</Link>
      </p>
    </AuthLayout>
  );
};

export default Login;
