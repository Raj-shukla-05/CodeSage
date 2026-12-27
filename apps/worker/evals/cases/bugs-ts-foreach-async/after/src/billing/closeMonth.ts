import { invoices } from './invoiceStore';
import { chargeCustomer } from './payments';
import { log } from '../log';

export async function closeMonth(month: string): Promise<void> {
  const open = await invoices.findOpen(month);
  const failed: string[] = [];

  open.forEach(async (invoice) => {
    try {
      await chargeCustomer(invoice.customerId, invoice.totalCents);
      await invoices.markPaid(invoice.id);
    } catch (err) {
      log.error({ err, invoiceId: invoice.id }, 'charge failed');
      failed.push(invoice.id);
    }
  });

  if (failed.length > 0) {
    throw new Error(`${failed.length} invoices could not be charged`);
  }
  await invoices.closeMonth(month);
  log.info({ month, count: open.length }, 'month closed');
}
