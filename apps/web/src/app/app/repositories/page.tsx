import type { Metadata } from 'next';
import Repositories from '@/views/Repositories';

export const metadata: Metadata = { title: 'Repositories' };
export default function Page() {
  return <Repositories />;
}
