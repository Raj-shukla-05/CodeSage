import { NextResponse } from 'next/server';
import { getContext, jsonError } from '@/lib/api';
import { askRepositories } from '@/lib/askServer';
import { canManage } from '@/lib/workspace';

export const dynamic = 'force-dynamic';

/** Repositories of the active workspace that can be asked about. */
export async function GET() {
  const ctx = await getContext();
  if (!ctx) return jsonError(401, 'Please sign in first.');
  return NextResponse.json({ success: true, canManage: canManage(ctx.role), repositories: await askRepositories(ctx.organizationId) });
}
