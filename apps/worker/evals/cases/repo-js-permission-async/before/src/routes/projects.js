import { Router } from 'express';
import { isAllowed } from '../auth/isAllowed.js';
import { requireLogin } from '../auth/requireLogin.js';
import { db } from '../db.js';

export const projects = Router();

projects.delete('/:id', requireLogin, async (req, res) => {
  const project = await db.project.findFirst({ where: { id: req.params.id, teamId: req.user.teamId } });
  if (!project) return res.status(404).end();
  if (!isAllowed(req.user, 'delete')) return res.status(403).end();
  await db.project.delete({ where: { id: project.id } });
  res.status(204).end();
});
