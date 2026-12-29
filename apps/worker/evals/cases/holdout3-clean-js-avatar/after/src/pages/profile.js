import { avatarUrl } from '../users/avatar.js';
import { initials } from '../users/initials.js';

export async function profileHeader(user) {
  const url = await avatarUrl(user.id);
  return { name: user.name, avatar: url ?? null, fallbackText: url ? null : initials(user.name) };
}
