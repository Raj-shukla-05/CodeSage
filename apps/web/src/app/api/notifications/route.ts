import { NextResponse } from 'next/server';
import { prisma } from '@codesage/db';
import { toDto } from '@codesage/notify';
import { getUser, jsonError } from '@/lib/api';

export const dynamic = 'force-dynamic';

/** The signed-in user's notifications, newest first, plus the unread count. */
export async function GET(req: Request) {
  const user = await getUser();
  if (!user) return jsonError(401, 'Please sign in first.');
  const limit = Math.min(50, Math.max(1, Number(new URL(req.url).searchParams.get('limit')) || 20));
  const [rows, unread] = await Promise.all([
    prisma.notification.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, take: limit }),
    prisma.notification.count({ where: { userId: user.id, readAt: null } }),
  ]);
  return NextResponse.json({ success: true, items: rows.map(toDto), unread });
}
