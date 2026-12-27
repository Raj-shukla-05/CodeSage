import type { Request, Response } from 'express';
import { isSigned } from '../billing/signature';
import { applyEvent } from '../billing/subscriptions';
import type { BillingEvent } from '../billing/types';
import { config } from '../config';
import { db } from '../db';
import { log } from '../log';

/** Mounted with express.text(), so the body is the raw string that was signed. */
export async function billingWebhook(req: Request, res: Response): Promise<void> {
  if (!isSigned(req.body, req.header('x-billing-signature'), config.billingSecret)) {
    res.status(401).end();
    return;
  }
  const event = JSON.parse(req.body) as BillingEvent;

  // The provider sends an event again until it gets a 2xx answer.
  const inserted = await db.billingEvent.createMany({
    data: [{ id: event.id, type: event.type }],
    skipDuplicates: true,
  });
  if (inserted.count === 0) {
    res.status(200).end();
    return;
  }

  try {
    await applyEvent(event);
    res.status(200).end();
  } catch (err) {
    log.error({ err, eventId: event.id }, 'billing event failed');
    res.status(500).end();
  }
}
