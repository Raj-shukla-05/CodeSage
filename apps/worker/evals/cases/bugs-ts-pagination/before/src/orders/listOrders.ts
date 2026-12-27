import { db } from '../db';

const MAX_PAGE_SIZE = 100;

export interface OrderRow {
  id: string;
  customerId: string;
  totalCents: number;
  createdAt: Date;
}

export async function listOrders(customerId: string): Promise<OrderRow[]> {
  return db.order.findMany({
    where: { customerId },
    orderBy: { createdAt: 'desc' },
    take: MAX_PAGE_SIZE,
  });
}
