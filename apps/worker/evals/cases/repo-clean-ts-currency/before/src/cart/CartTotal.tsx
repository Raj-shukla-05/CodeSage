import { formatCents } from '../format/money';

export function CartTotal({ cents }: { cents: number }) {
  return <strong>{formatCents(cents)}</strong>;
}
