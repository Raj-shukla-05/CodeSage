import { NextResponse } from 'next/server';
import { prisma } from '@codesage/db';
import { getContext, jsonError } from '@/lib/api';
import { findInWorkspace, getReviewUsage, toReviewDto } from '@/lib/reviews';

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const ctx = await getContext();
  if (!ctx) return jsonError(401, 'Please sign in first.');
  const found = await findInWorkspace((await params).id, ctx.user.id);
  if (!found) return jsonError(404, 'Review not found.');
  const usage = await getReviewUsage(found.review.id, found.role);
  return NextResponse.json({ success: true, review: toReviewDto(found.review, found.role, usage) });
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const ctx = await getContext();
  if (!ctx) return jsonError(401, 'Please sign in first.');
  const found = await findInWorkspace((await params).id, ctx.user.id);
  if (!found) return jsonError(404, 'Review not found.');
  // Authors can delete their own reviews; owners and admins can delete any in the workspace.
  if (found.review.userId !== ctx.user.id && found.role === 'member') {
    return jsonError(403, 'Only the author or a workspace admin can delete this review.');
  }
  await prisma.review.delete({ where: { id: found.review.id } });
  return NextResponse.json({ success: true });
}
