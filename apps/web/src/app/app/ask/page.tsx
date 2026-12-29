import type { Metadata } from 'next';
import AskCode from '@/views/AskCode';

export const metadata: Metadata = { title: 'Ask the code' };
export default function Page() {
  return <AskCode />;
}
