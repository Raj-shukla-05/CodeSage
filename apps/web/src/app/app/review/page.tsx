import type { Metadata } from 'next';
import Dashboard from '@/views/Dashboard';

export const metadata: Metadata = { title: 'Code review' };
export default function Page() {
  return <Dashboard />;
}
