import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@codesage/db';
import { DEFAULT_EMAIL_SETTINGS, type EmailSettings } from '@codesage/notify';
import { getUser, jsonError } from '@/lib/api';

export const dynamic = 'force-dynamic';

const schema = z.object({
  emailCritical: z.boolean(),
  emailFailed: z.boolean(),
  emailDone: z.boolean(),
  emailMemberJoined: z.boolean(),
  emailRoleChanged: z.boolean(),
});

const pick = (row: EmailSettings): EmailSettings => schema.parse({ ...row });

/** Which notifications the signed-in user also gets by email (personal, not per workspace). */
export async function GET() {
  const user = await getUser();
  if (!user) return jsonError(401, 'Please sign in first.');
  const row = await prisma.notificationSettings.findUnique({ where: { userId: user.id } });
  return NextResponse.json({ success: true, settings: row ? pick(row) : DEFAULT_EMAIL_SETTINGS });
}

export async function PUT(req: Request) {
  const user = await getUser();
  if (!user) return jsonError(401, 'Please sign in first.');
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError(400, 'Invalid settings.');
  await prisma.notificationSettings.upsert({
    where: { userId: user.id },
    create: { userId: user.id, ...parsed.data },
    update: parsed.data,
  });
  return NextResponse.json({ success: true, settings: parsed.data });
}
