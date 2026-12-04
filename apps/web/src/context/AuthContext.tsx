'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { authClient } from '@/lib/auth-client';
import { safeNext, withFlag } from '@/lib/safeNext';
import type { SessionUser } from '@/types';

interface AuthContextValue {
  user: SessionUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/** Thin wrapper over the Better Auth client. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const { data, isPending, refetch } = authClient.useSession();

  const login = async (email: string, password: string) => {
    const { error } = await authClient.signIn.email({ email, password });
    if (error) throw new Error(error.message || 'Sign in failed. Check your email and password.');
    await refetch();
  };

  const register = async (name: string, email: string, password: string) => {
    // callbackURL: where the emailed verification link lands — back to ?next= (e.g. an invite) or /app.
    const callbackURL = withFlag(safeNext(window.location.search), 'verified');
    const { error } = await authClient.signUp.email({ name, email, password, callbackURL });
    if (error) throw new Error(error.message || 'Couldn’t create your account. Try a different email.');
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
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider');
  return ctx;
}
