/** The currencies we sell in; all of them have two decimals. */
export type Currency = 'USD' | 'EUR' | 'GBP';

export function formatCents(cents: number, currency: Currency = 'USD'): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100);
}
