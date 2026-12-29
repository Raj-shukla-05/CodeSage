import { db } from '../db';
import { events } from '../events';

export async function markPaid(orderId: string, paymentId: string) {
  const order = await db.order.update({ where: { id: orderId }, data: { status: 'paid', paymentId } });
  await events.publish('order.payment_received', { orderId: order.id });
  return order;
}
