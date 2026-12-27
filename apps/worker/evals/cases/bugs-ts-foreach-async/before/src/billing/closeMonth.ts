import { invoices } from './invoiceStore';
import { chargeCustomer } from './payments';
import { log } from '../log';

export async function closeMonth(month: string): Promise<void> {
  const open = await invoices.findOpen(month);
  for (const invoice of open) {
    await chargeCustomer(invoice.customerId, invoice.totalCents);
    await invoices.markPaid(invoice.id);
  }
  await invoices.closeMonth(month);
  log.info({ month, count: open.length }, 'month closed');
}
