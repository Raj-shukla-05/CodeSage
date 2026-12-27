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

projects.patch('/projects/:id', requireLogin, async (req, res) => {
  const name = req.body.name;
  if (name !== undefined && (typeof name !== 'string' || !name.trim())) {
    return res.status(400).json({ error: 'Name must not be empty' });
  }

  const existing = await db.project.findUnique({ where: { id: req.params.id } });
  if (!existing) return res.status(404).json({ error: 'Not found' });

  const updated = await db.project.update({
    where: { id: existing.id },
    data: { ...req.body, updatedAt: new Date() },
  });
  return res.json(updated);
});
