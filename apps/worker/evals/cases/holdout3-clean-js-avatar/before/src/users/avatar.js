import { db } from '../db.js';

export async function avatarUrl(userId) {
  const row = await db.avatar.findUnique({ where: { userId } });
  return row ? row.url : '/img/nobody.png';
}
