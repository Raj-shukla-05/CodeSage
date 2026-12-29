import { db } from '../db.js';

export class UnknownPlan extends Error {}

export async function findPlan(id) {
  const plan = await db.plan.findUnique({ where: { id } });
  if (!plan || plan.archivedAt) {
    return null;
  }
  return plan;
}
