import { db } from '../db.js';

export async function isAllowed(user, action) {
  const role = await db.role.findUnique({ where: { name: user.role }, include: { actions: true } });
  return role !== null && role.actions.some((a) => a.name === action);
}
