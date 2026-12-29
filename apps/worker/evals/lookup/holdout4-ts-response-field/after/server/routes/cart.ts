import { Router } from 'express';
import { requireLogin } from '../auth';
import { db } from '../db';

export const cart = Router();

cart.get('/api/cart', requireLogin, async (req, res) => {
  const items = await db.cartItem.findMany({ where: { userId: req.user.id }, include: { product: true } });
  const totalCents = items.reduce((sum, i) => sum + i.quantity * i.product.priceCents, 0);
  res.json({ items: items.map((i) => ({ name: i.product.name, quantity: i.quantity })), totalCents });
});
