import { Router } from 'express';
import { db } from '../db';
import { requireLogin } from '../middleware/auth';

export const projects = Router();

projects.get('/projects/:id', requireLogin, async (req, res) => {
  const project = await db.project.findFirst({
    where: { id: req.params.id, members: { some: { userId: req.user.id } } },
  });
  if (!project) return res.status(404).json({ error: 'Not found' });
  return res.json(project);
});
