import { queue } from '../queue.js';

/** The partner gets it as the "type" of the webhook. */
export async function announceRefund(refund) {
  await queue.add('refund.completed', { refundId: refund.id, cents: refund.cents });
}
