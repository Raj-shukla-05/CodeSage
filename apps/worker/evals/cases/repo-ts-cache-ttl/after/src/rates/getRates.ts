import { recall, remember } from '../cache/store';
import { fetchRates, type Rates } from './provider';

const KEEP = 15 * 60 * 1000;

/** Rates change every few minutes; a quarter of an hour old is still fine. */
export async function getRates(base: string): Promise<Rates> {
  const key = `rates:${base}`;
  const known = await recall<Rates>(key);
  if (known) return known;
  const rates = await fetchRates(base);
  await remember(key, rates, KEEP);
  return rates;
}
