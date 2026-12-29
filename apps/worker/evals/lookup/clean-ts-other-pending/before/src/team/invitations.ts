import { db } from '../db';

export const openInvitations = (teamId: string) => db.invitation.findMany({ where: { teamId, status: 'pending' }, orderBy: { createdAt: 'desc' }, take: 50 });
