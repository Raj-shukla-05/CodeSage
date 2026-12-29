import { db } from '../db';

/** A new order waits for its payment. */
export async function createOrder(userId: string, itemIds: string[]) {
  return db.order.create({ data: { userId, status: 'awaiting_payment', items: { connect: itemIds.map((id) => ({ id })) } } });
}
