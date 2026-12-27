import { crm } from '../crm';
import { log } from '../log';
import { sleep } from '../sleep';
import type { Contact } from '../types';

/** The CRM refuses more than 5 requests a second. */
const PAUSE_MS = 200;

export async function syncContact(contact: Contact): Promise<void> {
  await crm.upsert(contact);
  log.info({ id: contact.id }, 'contact synced');
}

/** Syncs one by one on purpose, to stay under the CRM's rate limit. Returns the ids that failed. */
export async function syncContacts(contacts: Contact[]): Promise<string[]> {
  const failed: string[] = [];
  for (const contact of contacts) {
    try {
      await syncContact(contact);
    } catch (err) {
      log.warn({ err, id: contact.id }, 'contact not synced');
      failed.push(contact.id);
    }
    await sleep(PAUSE_MS);
  }
  return failed;
}
