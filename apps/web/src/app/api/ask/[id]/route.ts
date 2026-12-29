import { NextResponse } from 'next/server';
import { prisma } from '@codesage/db';
import { getContext, jsonError } from '@/lib/api';
import { toItem } from '@/lib/askServer';

export const dynamic = 'force-dynamic';

/** One of the user's own questions, with its progress or answer. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getContext();
  if (!ctx) return jsonError(401, 'Please sign in first.');
  const row = await prisma.repoQuestion.findFirst({ where: { id: (await params).id, userId: ctx.user.id, organizationId: ctx.organizationId } });
  if (!row) return jsonError(404, 'Question not found.');
  return NextResponse.json({ success: true, item: toItem(row) });
}
