'use client';

import { AuthProvider } from '@/context/AuthContext';
import { ReviewProvider } from '@/context/ReviewContext';

export default function Providers({ children }) {
  return (
    <AuthProvider>
      <ReviewProvider>{children}</ReviewProvider>
    </AuthProvider>
  );
}
