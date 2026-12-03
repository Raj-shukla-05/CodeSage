import { NextResponse } from 'next/server';
import { prisma } from '@codesage/db';
import { getUser, jsonError } from '@/lib/api';

export async function GET(req: Request) {
  const user = await getUser();
  if (!user) return jsonError(401, 'Please sign in first.');

  const params = new URL(req.url).searchParams;
  const page = Math.max(1, Number(params.get('page')) || 1);
  const limit = Math.min(50, Math.max(1, Number(params.get('limit')) || 10));

  const [total, rows] = await Promise.all([
    prisma.review.count({ where: { userId: user.id } }),
    prisma.review.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
      select: { id: true, language: true, explanation: true, detectedIssues: true, createdAt: true },
    }),
  ]);

  const totalPages = Math.ceil(total / limit);
  return NextResponse.json({
    success: true,
    items: rows.map((r) => ({ ...r, _id: r.id })),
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
