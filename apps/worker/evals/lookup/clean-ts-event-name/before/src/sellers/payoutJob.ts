import { db } from '../db';
import { events } from '../events';

export async function finishPayout(orderId: string) {
  await db.order.update({ where: { id: orderId }, data: { paidOutAt: new Date() } });
  await events.publish('order.paid_out', { orderId });
}
