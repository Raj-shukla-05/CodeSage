import { NextResponse } from 'next/server';
import { prisma } from '@codesage/db';
import { getUser, jsonError } from '@/lib/api';
import { toReviewDto } from '@/lib/reviews';

type Ctx = { params: Promise<{ id: string }> };

async function findOwned(id: string, userId: string) {
  const review = await prisma.review.findUnique({ where: { id } });
  return review && review.userId === userId ? review : null;
}

export async function GET(_req: Request, { params }: Ctx) {
  const user = await getUser();
  if (!user) return jsonError(401, 'Please sign in first.');
  const review = await findOwned((await params).id, user.id);
  if (!review) return jsonError(404, 'Review not found.');
  return NextResponse.json({ success: true, review: toReviewDto(review) });
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const user = await getUser();
  if (!user) return jsonError(401, 'Please sign in first.');
  const review = await findOwned((await params).id, user.id);
  if (!review) return jsonError(404, 'Review not found.');
  await prisma.review.delete({ where: { id: review.id } });
  return NextResponse.json({ success: true });
}
