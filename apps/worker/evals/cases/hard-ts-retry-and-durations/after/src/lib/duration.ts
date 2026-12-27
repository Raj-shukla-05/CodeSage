const UNITS = { s: 1, m: 60, h: 3600, d: 86_400 } as const;

/** "90s", "15m", "2h" or "30d" as a number of seconds. */
export function parseDuration(text: string): number {
  const match = /^(\d+)([smhd])$/.exec(text.trim());
  if (!match) throw new Error(`Not a duration: "${text}"`);
  return Number(match[1]) * UNITS[match[2] as keyof typeof UNITS];
}
