/** How long each kind of value is kept, in seconds. */
export const TTL = {
  profile: 300,
  rates: 3600,
} as const;

export type Kind = keyof typeof TTL;
