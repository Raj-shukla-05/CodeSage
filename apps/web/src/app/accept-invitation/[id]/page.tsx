import type { Metadata } from 'next';
import AcceptInvitation from '@/views/AcceptInvitation';

export const metadata: Metadata = { title: 'Workspace invitation' };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <AcceptInvitation id={(await params).id} />;
}
