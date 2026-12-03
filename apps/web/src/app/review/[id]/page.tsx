import type { Metadata } from 'next';
import ReviewDetail from '@/views/ReviewDetail';

export const metadata: Metadata = { title: 'Review' };
export default function Page() {
  return <ReviewDetail />;
}
