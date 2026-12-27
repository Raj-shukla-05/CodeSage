import { NextResponse } from 'next/server';
import { getContext, jsonError } from '@/lib/api';
import { getRecentReviews, getWorkspaceCosts, getWorkspaceFeedback, getWorkspaceStats } from '@/lib/stats';
import { canManage } from '@/lib/workspace';

export const dynamic = 'force-dynamic';

/** Overview numbers + recent reviews for the active workspace. AI costs are for owners and admins only. */
export async function GET() {
  const ctx = await getContext();
  if (!ctx) return jsonError(401, 'Please sign in first.');
  const [stats, recent, costs, feedback] = await Promise.all([getWorkspaceStats(ctx.organizationId), getRecentReviews(ctx.organizationId), canManage(ctx.role) ? getWorkspaceCosts(ctx.organizationId) : null, getWorkspaceFeedback(ctx.organizationId)]);
  return NextResponse.json({ success: true, stats, recent, costs, feedback });
}
