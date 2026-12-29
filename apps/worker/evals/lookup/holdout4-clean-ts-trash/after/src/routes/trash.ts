import { Router } from 'express';
import { requireLogin } from '../auth';
import { db } from '../db';

export const trash = Router();
trash.use(requireLogin);

trash.get('/', async (req, res) => {
  res.json(await db.note.findMany({ where: { teamId: req.user.teamId, deletedAt: { not: null } }, orderBy: { deletedAt: 'desc' }, take: 50 }));
});

trash.post('/:id/restore', async (req, res) => {
  const { count } = await db.note.updateMany({ where: { id: req.params.id, teamId: req.user.teamId, deletedAt: { not: null } }, data: { deletedAt: null } });
  res.status(count ? 204 : 404).end();
});
