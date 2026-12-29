import { db } from '../db.js';
import { log } from '../log.js';
import { findPlan, UnknownPlan } from '../plans/findPlan.js';
import { createInvoice } from './createInvoice.js';

export async function renewAll(subscriptions) {
  for (const subscription of subscriptions) {
    try {
      await renewSubscription(subscription);
    } catch (err) {
      if (!(err instanceof UnknownPlan)) throw err;
      log.warn({ id: subscription.id }, 'plan is gone, not renewed');
    }
  }
}

async function renewSubscription(subscription) {
  const plan = await findPlan(subscription.planId);
  await createInvoice(subscription.customerId, plan.priceCents);
  await db.subscription.update({ where: { id: subscription.id }, data: { renewedAt: new Date() } });
}
