import { pool } from '../db.js';

/** Called on every signed-in request. */
export async function touch(userId) {
  await pool.query('UPDATE users SET last_active_at = now() WHERE id = $1', [userId]);
}
