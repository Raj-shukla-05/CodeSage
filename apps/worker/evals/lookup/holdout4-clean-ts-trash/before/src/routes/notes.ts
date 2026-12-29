import { Router } from 'express';
import { requireLogin } from '../auth';
import { db } from '../db';

export const notes = Router();
notes.use(requireLogin);

notes.get('/', async (req, res) => {
  res.json(await db.note.findMany({ where: { teamId: req.user.teamId, deletedAt: null }, orderBy: { createdAt: 'desc' }, take: 50 }));
});

notes.delete('/:id', async (req, res) => {
  const { count } = await db.note.updateMany({ where: { id: req.params.id, teamId: req.user.teamId, deletedAt: null }, data: { deletedAt: new Date() } });
  res.status(count ? 204 : 404).end();
});
