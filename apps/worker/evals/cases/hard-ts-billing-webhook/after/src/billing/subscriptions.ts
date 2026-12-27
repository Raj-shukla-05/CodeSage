import { db } from '../db';
import type { BillingEvent } from './types';

export async function applyEvent(event: BillingEvent): Promise<void> {
  const { customerId, plan, periodEnd } = event.data;

  if (event.type === 'subscription.cancelled') {
    await db.workspace.update({
      where: { billingCustomerId: customerId },
      data: { cancelAtPeriodEnd: true },
    });
    return;
  }

  await db.workspace.update({
    where: { billingCustomerId: customerId },
    data: { plan, cancelAtPeriodEnd: false, paidUntil: new Date(periodEnd) },
  });
}
