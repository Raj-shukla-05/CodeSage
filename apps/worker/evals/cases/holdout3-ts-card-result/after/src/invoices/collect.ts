import { db } from '../db';
import { log } from '../log';
import { chargeCard } from '../payments/chargeCard';

export async function openInvoices() {
  return db.invoice.findMany({ where: { status: 'open' } });
}

/** Runs once a night, one at a time. A customer whose card fails is tried again the next night. */
export async function collectAll() {
  for (const invoice of await openInvoices()) {
    try {
      await chargeCard(invoice.customerId, invoice.amountCents, `invoice-${invoice.id}`);
      await db.invoice.update({ where: { id: invoice.id }, data: { status: 'paid' } });
    } catch (err) {
      log.warn({ err, invoice: invoice.id }, 'charge failed');
    }
  }
}
