'use client';

import React, { createContext } from 'react';
import { authClient } from '@/lib/auth-client';

export const AuthContext = createContext(null);

const messageOf = (error, fallback) => error?.message || fallback;

/** Thin wrapper over Better Auth so existing components keep the same API. */
export const AuthProvider = ({ children }) => {
  const { data, isPending, refetch } = authClient.useSession();

  const login = async (email, password) => {
    const { error } = await authClient.signIn.email({ email, password });
    if (error) throw new Error(messageOf(error, 'Sign in failed. Check your email and password.'));
    await refetch();
  };

  const register = async (name, email, password) => {
    const { error } = await authClient.signUp.email({ name, email, password });
    if (error) throw new Error(messageOf(error, 'Couldn’t create your account. Try a different email.'));
    await refetch();
  };

  const logout = async () => {
    await authClient.signOut();
    await refetch();
  };

  return (
    <AuthContext.Provider value={{ user: data?.user ?? null, loading: isPending, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
};
