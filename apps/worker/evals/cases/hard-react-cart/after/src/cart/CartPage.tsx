import { useReducer, useState } from 'react';
import { CartSummary } from './CartSummary';
import { cartReducer, type CartItem } from './cartReducer';
import { CouponField } from './CouponField';
import { EmptyCart } from './EmptyCart';

export function CartPage({ initialItems }: { initialItems: CartItem[] }) {
  const [state, dispatch] = useReducer(cartReducer, { items: initialItems });
  const [discountPercent, setDiscountPercent] = useState(0);

  if (state.items.length === 0) return <EmptyCart />;
  return (
    <main>
      <ul>
        {state.items.map((item) => (
          <li key={item.sku}>
            {item.name}
            <button onClick={() => dispatch({ type: 'setQuantity', sku: item.sku, quantity: item.quantity - 1 })}>Less</button>
            {item.quantity}
            <button onClick={() => dispatch({ type: 'setQuantity', sku: item.sku, quantity: item.quantity + 1 })}>More</button>
            <button onClick={() => dispatch({ type: 'remove', sku: item.sku })}>Remove</button>
          </li>
        ))}
      </ul>
      <CouponField onApply={setDiscountPercent} />
      <CartSummary items={state.items} discountPercent={discountPercent} />
    </main>
  );
}
