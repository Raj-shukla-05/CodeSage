import { pool } from '../db.js';
import { sendMail } from '../mail.js';

/** Runs every Monday. */
export async function remindInactive() {
  const { rows } = await pool.query("SELECT email FROM users WHERE last_seen < now() - interval '30 days'");
  for (const { email } of rows) await sendMail(email, 'We miss you');
}
