import { db } from '../db';

const ALLOWED = /^[a-z0-9_]{3,20}$/;

export type SetUsernameResult = 'saved' | 'invalid' | 'taken';

/** Usernames are part of the public profile address, so each one belongs to one person. */
export async function setUsername(userId: string, input: string): Promise<SetUsernameResult> {
  const username = input.trim().toLowerCase();
  if (!ALLOWED.test(username)) return 'invalid';

  const owner = await db.profile.findFirst({ where: { username } });
  if (owner && owner.userId !== userId) return 'taken';

  await db.profile.update({ where: { userId }, data: { username } });
  return 'saved';
}
