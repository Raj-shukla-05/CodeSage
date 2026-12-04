import { NextResponse } from 'next/server';
import { getContext, jsonError } from '@/lib/api';
import { getActivity } from '@/lib/stats';

export const dynamic = 'force-dynamic';

/** Recent review events in the active workspace (Overview feed + notification bell). */
export async function GET(req: Request) {
  const ctx = await getContext();
  if (!ctx) return jsonError(401, 'Please sign in first.');
  const limit = Math.min(30, Math.max(1, Number(new URL(req.url).searchParams.get('limit')) || 10));
  return NextResponse.json({ success: true, items: await getActivity(ctx.organizationId, limit) });
}
