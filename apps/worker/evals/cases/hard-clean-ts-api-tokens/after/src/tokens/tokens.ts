import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { db } from '../db';
import { log } from '../log';
import type { ApiToken, NewToken } from './types';

const PREFIX = 'app_';
const MAX_TOKENS = 20;
const DAY_MS = 86_400_000;
/** Saving every use would mean one write per request. */
const LAST_USED_EVERY_MS = 60_000;

/** Tokens are 256 random bits, so a fast hash is enough: there is nothing to guess from a list. */
const hashToken = (secret: string): Buffer => createHash('sha256').update(secret).digest();

/** Creates a token. The secret is returned once and never stored. */
export async function createToken(userId: string, name: string, days: number): Promise<NewToken> {
  if (!Number.isInteger(days) || days < 1 || days > 365) throw new RangeError('days must be 1 to 365');

  const id = randomBytes(8).toString('hex');
  const secret = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + days * DAY_MS);

  // Locks the user's row, so two requests can't both take the last place.
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
    const count = await tx.apiToken.count({ where: { userId } });
    if (count >= MAX_TOKENS) throw new Error(`At most ${MAX_TOKENS} tokens per user`);
    await tx.apiToken.create({ data: { id, userId, name, hash: hashToken(secret), expiresAt } });
  });
  return { id, token: `${PREFIX}${id}.${secret}`, expiresAt };
}

/** The token's record when it is valid, otherwise null. */
export async function verifyToken(token: string): Promise<ApiToken | null> {
  if (!token.startsWith(PREFIX)) return null;
  const [id, secret] = token.slice(PREFIX.length).split('.');
  if (!id || !secret) return null;

  const found = await db.apiToken.findUnique({ where: { id } });
  if (!found) return null;
  // Both sides are SHA-256 digests, so their lengths are always equal.
  if (!timingSafeEqual(Buffer.from(found.hash), hashToken(secret))) return null;
  if (found.expiresAt.getTime() <= Date.now()) return null;

  const lastUsed = found.lastUsedAt?.getTime() ?? 0;
  if (Date.now() - lastUsed > LAST_USED_EVERY_MS) {
    // Not awaited on purpose: a request shouldn't wait for, or fail on, this.
    void db.apiToken
      .updateMany({ where: { id }, data: { lastUsedAt: new Date() } })
      .catch((err: unknown) => log.warn({ err, tokenId: id }, 'could not save last use'));
  }
  return found;
}

/** Deletes a token of this user. False when there is no such token. */
export async function revokeToken(userId: string, id: string): Promise<boolean> {
  const { count } = await db.apiToken.deleteMany({ where: { id, userId } });
  return count > 0;
}
