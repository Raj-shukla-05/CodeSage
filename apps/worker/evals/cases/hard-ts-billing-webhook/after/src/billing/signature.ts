import { createHmac, timingSafeEqual } from 'node:crypto';

/** Checks the hex signature the billing provider sends with every event. */
export function isSigned(rawBody: string, signature: string | undefined, secret: string): boolean {
  if (!signature) return false;
  const expected = createHmac('sha256', secret).update(rawBody).digest();
  return timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}
