import { formatCents } from '../format/money';

export const invoiceLines = (items: { name: string; cents: number }[]) => items.map((i) => `${i.name}: ${formatCents(i.cents)}`);
