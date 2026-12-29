import { db } from '../db';

export const unpaidOrders = (userId: string) => db.order.findMany({ where: { userId, status: 'pending' }, orderBy: { createdAt: 'desc' }, take: 50 });
