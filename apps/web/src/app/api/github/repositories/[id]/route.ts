import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@codesage/db';
import { REVIEW_MODES } from '@codesage/github';
import { getContext, jsonError } from '@/lib/api';
import { log } from '@/lib/logger';
import { canManage } from '@/lib/workspace';

export const dynamic = 'force-dynamic';

const bodySchema = z
  .object({ reviewMode: z.enum(REVIEW_MODES), repliesEnabled: z.boolean() })
  .partial()
  .strict()
  .refine((b) => Object.keys(b).length > 0);

/** What CodeSage may post on this repository by itself: finished reviews, answers to questions (owners and admins only). */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getContext();
  if (!ctx) return jsonError(401, 'Please sign in first.');
  if (!canManage(ctx.role)) return jsonError(403, 'Only workspace owners and admins can change this.');
  const body = bodySchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return jsonError(400, 'Invalid repository settings.');
  const id = Number((await params).id);
  const { count } = Number.isSafeInteger(id)
    ? await prisma.githubRepository.updateMany({ where: { id, installation: { organizationId: ctx.organizationId } }, data: body.data })
    : { count: 0 };
  if (!count) return jsonError(404, 'Repository not found.');
  log.info({ repositoryId: id, organizationId: ctx.organizationId, by: ctx.user.id, ...body.data }, 'repository settings changed');
  return NextResponse.json({ success: true, ...body.data });
}
