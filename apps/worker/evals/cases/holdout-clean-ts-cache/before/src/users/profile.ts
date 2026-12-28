import { db } from '../db';

export const getProfile = (id: string) => db.profile.findUniqueOrThrow({ where: { id } });
