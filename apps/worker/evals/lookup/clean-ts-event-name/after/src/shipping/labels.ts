import { db } from '../db';
import { events } from '../events';
import { carrier } from './carrier';

export function startShipping() {
  events.on('order.payment_received', async ({ orderId }) => {
    const order = await db.order.findUniqueOrThrow({ where: { id: orderId }, include: { address: true } });
    const label = await carrier.createLabel(order.address);
    await db.shipment.create({ data: { orderId, labelUrl: label.url } });
  });
}
