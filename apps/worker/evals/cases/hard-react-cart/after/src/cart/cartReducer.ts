export interface CartItem {
  sku: string;
  name: string;
  priceCents: number;
  quantity: number;
}

export interface CartState {
  items: CartItem[];
}

export type CartAction =
  | { type: 'add'; item: CartItem }
  | { type: 'setQuantity'; sku: string; quantity: number }
  | { type: 'remove'; sku: string };

export function cartReducer(state: CartState, action: CartAction): CartState {
  switch (action.type) {
    case 'add': {
      const known = state.items.some((i) => i.sku === action.item.sku);
      if (!known) return { items: [...state.items, action.item] };
      return {
        items: state.items.map((i) => (i.sku === action.item.sku ? { ...i, quantity: i.quantity + action.item.quantity } : i)),
      };
    }
    case 'setQuantity': {
      const item = state.items.find((i) => i.sku === action.sku);
      if (item) item.quantity = Math.max(1, action.quantity);
      return { ...state };
    }
    case 'remove':
      return { items: state.items.filter((i) => i.sku !== action.sku) };
  }
}
