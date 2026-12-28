import { db } from '../db';
import { DEFAULTS, type Preferences } from './types';

/** The `value` column holds JSON that only savePreferences writes. */
export async function loadPreferences(userId: string): Promise<Preferences> {
  const row = await db.preference.findUnique({ where: { userId } });
  // Defaults first, so rows saved before a new setting existed still work.
  return row ? { ...DEFAULTS, ...(JSON.parse(row.value) as Partial<Preferences>) } : DEFAULTS;
}

export async function savePreferences(userId: string, preferences: Preferences): Promise<void> {
  const value = JSON.stringify(preferences);
  await db.preference.upsert({
    where: { userId },
    create: { userId, value },
    update: { value },
  });
}
