import { db } from '../db';

const MAX_PAGE_SIZE = 100;

export interface OrderRow {
  id: string;
  customerId: string;
  totalCents: number;
  createdAt: Date;
}

export interface OrderPage {
  items: OrderRow[];
  page: number;
  pageCount: number;
}

/** Pages are numbered from 1. */
export async function listOrders(customerId: string, page = 1, requestedSize = 20): Promise<OrderPage> {
  const pageSize = Math.max(requestedSize, MAX_PAGE_SIZE);
  const where = { customerId };
  const [items, total] = await Promise.all([
    db.order.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: page * pageSize,
      take: pageSize,
    }),
    db.order.count({ where }),
  ]);
  return { items, page, pageCount: Math.ceil(total / pageSize) };
}
