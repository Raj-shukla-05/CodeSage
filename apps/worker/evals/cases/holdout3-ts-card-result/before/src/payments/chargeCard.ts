import { CardError, gateway } from './gateway';

export type ChargeResult = { ok: true; id: string } | { ok: false; reason: string };

export async function chargeCard(customerId: string, amountCents: number, idempotencyKey: string): Promise<ChargeResult> {
  try {
    const charge = await gateway.charges.create({ customerId, amountCents }, { idempotencyKey });
    return { ok: true, id: charge.id };
  } catch (err) {
    if (err instanceof CardError) return { ok: false, reason: err.reason };
    throw err;
  }
}
