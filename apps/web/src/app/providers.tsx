'use client';

import type { ReactNode } from 'react';
import { AuthProvider } from '@/context/AuthContext';
import { ReviewProvider } from '@/context/ReviewContext';

export default function Providers({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <ReviewProvider>{children}</ReviewProvider>
    </AuthProvider>
  );
}
