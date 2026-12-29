import { db } from '../db';
import { events } from '../events';

/** Published by the nightly payout job, once the seller has the money. */
export function startStatements() {
  events.on('order.paid_out', async ({ orderId }) => {
    await db.statementLine.create({ data: { orderId, kind: 'payout' } });
  });
}
