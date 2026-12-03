import { headers } from 'next/headers';
import { NextResponse } from 'next/server';
import { auth } from './auth';

export function jsonError(status: number, error: string) {
  return NextResponse.json({ success: false, error }, { status });
}

/** Returns the signed-in user, or null. */
export async function getUser() {
  const session = await auth.api.getSession({ headers: await headers() });
  return session?.user ?? null;
}

/** Fixed-window, in-process rate limiter. Moves to Redis with the worker service. */
const hits = new Map<string, { count: number; resetAt: number }>();
export function rateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const entry = hits.get(key);
  if (!entry || entry.resetAt <= now) {
    hits.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  entry.count += 1;
  return entry.count <= limit;
}
