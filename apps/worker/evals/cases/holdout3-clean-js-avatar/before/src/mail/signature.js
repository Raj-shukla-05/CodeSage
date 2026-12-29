import { avatarUrl } from '../users/avatar.js';

export async function signature(user) {
  const url = await avatarUrl(user.id);
  return url ? { text: user.name, image: url } : { text: user.name };
}
