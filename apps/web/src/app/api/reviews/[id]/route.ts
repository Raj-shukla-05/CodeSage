import { NextResponse } from 'next/server';
import { prisma } from '@codesage/db';
import { getContext, jsonError } from '@/lib/api';
import { toReviewDto } from '@/lib/reviews';

type Ctx = { params: Promise<{ id: string }> };

/** A review is visible to members of the workspace it belongs to. */
async function findInWorkspace(id: string, userId: string) {
  const review = await prisma.review.findUnique({ where: { id } });
  if (!review) return null;
  const member = await prisma.member.findUnique({
    where: { organizationId_userId: { organizationId: review.organizationId, userId } },
    select: { role: true },
  });
  return member ? { review, role: member.role } : null;
}

export async function GET(_req: Request, { params }: Ctx) {
  const ctx = await getContext();
  if (!ctx) return jsonError(401, 'Please sign in first.');
  const found = await findInWorkspace((await params).id, ctx.user.id);
  if (!found) return jsonError(404, 'Review not found.');
  return NextResponse.json({ success: true, review: toReviewDto(found.review) });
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
