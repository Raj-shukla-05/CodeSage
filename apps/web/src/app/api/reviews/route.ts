import { NextResponse } from 'next/server';
import { prisma } from '@codesage/db';
import { getContext, jsonError } from '@/lib/api';

export async function GET(req: Request) {
  const ctx = await getContext();
  if (!ctx) return jsonError(401, 'Please sign in first.');
  // Everything in the active workspace, from every member.
  // Only finished reviews; in-progress ones are shown by the editor that started them.
  const where = { organizationId: ctx.organizationId, status: 'done' };

  const params = new URL(req.url).searchParams;
  const page = Math.max(1, Number(params.get('page')) || 1);
  const limit = Math.min(50, Math.max(1, Number(params.get('limit')) || 10));

  const [total, rows] = await Promise.all([
    prisma.review.count({ where }),
    prisma.review.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
      select: { id: true, language: true, repoFullName: true, prNumber: true, prTitle: true, explanation: true, detectedIssues: true, createdAt: true, user: { select: { name: true } } },
    }),
  ]);

  const totalPages = Math.ceil(total / limit);
  return NextResponse.json({
    success: true,
    items: rows.map(({ user, ...r }) => ({ ...r, _id: r.id, author: user?.name ?? 'Deleted user' })),
    pagination: {
      totalItems: total,
      totalPages,
      currentPage: page,
      limit,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
    },
  });
}
