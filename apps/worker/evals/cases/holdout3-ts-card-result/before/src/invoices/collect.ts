import { db } from '../db';

export async function openInvoices() {
  return db.invoice.findMany({ where: { status: 'open' } });
}
