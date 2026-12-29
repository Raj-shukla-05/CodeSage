import { db } from '../db.js';

/** Null when the user has no avatar: each page decides what to show then. */
export async function avatarUrl(userId) {
  const row = await db.avatar.findUnique({ where: { userId } });
  return row ? row.url : null;
}
