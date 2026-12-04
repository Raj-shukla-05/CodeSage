import { NextResponse } from 'next/server';
import { prisma } from '@codesage/db';
import { DEFAULT_PREFERENCES, reviewPreferencesSchema } from '@codesage/ai';
import { getContext, jsonError } from '@/lib/api';
import { canManage } from '@/lib/workspace';
import { log } from '@/lib/logger';

export const dynamic = 'force-dynamic';

async function current(organizationId: string) {
  const row = await prisma.reviewSettings.findUnique({ where: { organizationId } });
  const parsed = row && reviewPreferencesSchema.safeParse(row);
  return parsed && parsed.success ? parsed.data : DEFAULT_PREFERENCES;
}

/** Review preferences of the active workspace (any member can read them). */
export async function GET() {
  const ctx = await getContext();
  if (!ctx) return jsonError(401, 'Please sign in first.');
  return NextResponse.json({ success: true, preferences: await current(ctx.organizationId), canEdit: canManage(ctx.role) });
}

/** Update them (owners and admins only). */
export async function PUT(req: Request) {
  const ctx = await getContext();
  if (!ctx) return jsonError(401, 'Please sign in first.');
  if (!canManage(ctx.role)) return jsonError(403, 'Only workspace owners and admins can change review preferences.');

  const parsed = reviewPreferencesSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError(400, parsed.error.issues[0]?.message ?? 'Invalid preferences.');

  const data = { ...parsed.data, updatedById: ctx.user.id };
  await prisma.reviewSettings.upsert({
    where: { organizationId: ctx.organizationId },
    create: { organizationId: ctx.organizationId, ...data },
    update: data,
  });
  log.info({ organizationId: ctx.organizationId, by: ctx.user.id, strictness: data.strictness, focus: data.focusAreas }, 'review preferences updated');
  return NextResponse.json({ success: true, preferences: parsed.data });
}
