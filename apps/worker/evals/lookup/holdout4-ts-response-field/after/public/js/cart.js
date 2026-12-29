const badge = document.querySelector('#cart-total');

export async function refreshCart() {
  const response = await fetch('/api/cart');
  if (!response.ok) return;
  const { items, total } = await response.json();
  badge.textContent = items.length ? `$${(total / 100).toFixed(2)}` : '';
}
