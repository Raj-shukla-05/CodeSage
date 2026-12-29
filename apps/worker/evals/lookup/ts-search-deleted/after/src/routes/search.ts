import { Router } from 'express';
import { z } from 'zod';
import { requireLogin } from '../auth';
import { db } from '../db';

export const search = Router();
search.use(requireLogin);

const querySchema = z.object({ q: z.string().trim().min(2).max(100) });

search.get('/', async (req, res) => {
  const query = querySchema.safeParse(req.query);
  if (!query.success) return res.status(400).json({ error: 'Search for 2 to 100 characters.' });
  const found = await db.note.findMany({
    where: { teamId: req.user.teamId, title: { contains: query.data.q, mode: 'insensitive' } },
    orderBy: { createdAt: 'desc' },
    take: 20,
  });
  res.json(found);
});
