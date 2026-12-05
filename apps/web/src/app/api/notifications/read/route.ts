import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@codesage/db';
import { getUser, jsonError } from '@/lib/api';

const bodySchema = z.object({ ids: z.array(z.string().min(1)).max(100).optional() });

/** Marks the given notifications read, or all of them when no ids are sent. */
export async function POST(req: Request) {
  const user = await getUser();
  if (!user) return jsonError(401, 'Please sign in first.');
  const parsed = bodySchema.safeParse((await req.json().catch(() => null)) ?? {});
  if (!parsed.success) return jsonError(400, 'Invalid request.');
  const { ids } = parsed.data;
  await prisma.notification.updateMany({
    where: { userId: user.id, readAt: null, ...(ids ? { id: { in: ids } } : {}) },
    data: { readAt: new Date() },
  });
  const unread = await prisma.notification.count({ where: { userId: user.id, readAt: null } });
  return NextResponse.json({ success: true, unread });
}
