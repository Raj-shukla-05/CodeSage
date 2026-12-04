import { NextResponse } from 'next/server';
import { getContext, jsonError } from '@/lib/api';
import { getRecentReviews, getWorkspaceStats } from '@/lib/stats';

export const dynamic = 'force-dynamic';

/** Overview numbers + recent reviews for the active workspace. */
export async function GET() {
  const ctx = await getContext();
  if (!ctx) return jsonError(401, 'Please sign in first.');
  const [stats, recent] = await Promise.all([getWorkspaceStats(ctx.organizationId), getRecentReviews(ctx.organizationId)]);
  return NextResponse.json({ success: true, stats, recent });
}
