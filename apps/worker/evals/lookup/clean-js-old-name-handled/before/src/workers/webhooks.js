import { queue } from '../queue.js';
import { sendWebhook } from '../sendWebhook.js';

// Jobs that were added before a rename can still be waiting.
const NEW_NAMES = { 'refund.done': 'refund.completed' };

queue.process(async (job) => {
  const type = NEW_NAMES[job.name] ?? job.name;
  if (type === 'refund.completed') await sendWebhook(type, job.data);
});
