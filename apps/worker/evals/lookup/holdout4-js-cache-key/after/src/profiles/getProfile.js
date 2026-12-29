import { cache } from '../cache.js';
import { db } from '../db.js';

const HOUR = 3600;

export async function getProfile(userId) {
  const key = `profile:v2:${userId}`;
  const saved = await cache.get(key);
  if (saved) return JSON.parse(saved);
  const profile = await db.user.findUnique({ where: { id: userId }, select: { id: true, name: true, bio: true, avatarUrl: true } });
  if (profile) await cache.set(key, JSON.stringify(profile), { EX: HOUR });
  return profile;
}
