import { cached } from '../cache/cached';
import { db } from '../db';
import { TTL } from '../cache/ttl';

export const getProfile = (id: string) => cached('profile', id, () => db.profile.findUniqueOrThrow({ where: { id } }));

/** For the Cache-Control header, which is in seconds as well. */
export const profileMaxAge = TTL.profile;
