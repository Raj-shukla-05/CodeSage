import { useMemo } from 'react';
import { formatCents } from '../format';
import type { CartItem } from './cartReducer';

interface Props {
  items: CartItem[];
  /** 0 to 100, changes when a coupon is entered. */
  discountPercent: number;
}

export function CartSummary({ items, discountPercent }: Props) {
  const totalCents = useMemo(() => {
    const sum = items.reduce((total, item) => total + item.priceCents * item.quantity, 0);
    return Math.round(sum * (1 - discountPercent / 100));
  }, [items]);

  return (
    <dl>
      <dt>Discount</dt>
      <dd>{discountPercent}%</dd>
      <dt>Total</dt>
      <dd>{formatCents(totalCents)}</dd>
    </dl>
  );
}
