import { cache } from '../cache.js';
import { db } from '../db.js';

export async function updateProfile(userId, { name, bio }) {
  await db.user.update({ where: { id: userId }, data: { name, bio } });
  await cache.del(`profile:${userId}`);
}
