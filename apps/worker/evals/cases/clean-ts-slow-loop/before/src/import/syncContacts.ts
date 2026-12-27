import { crm } from '../crm';
import { log } from '../log';
import type { Contact } from '../types';

export async function syncContact(contact: Contact): Promise<void> {
  await crm.upsert(contact);
  log.info({ id: contact.id }, 'contact synced');
}
