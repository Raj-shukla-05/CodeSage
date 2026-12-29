import { fetchRates, type Rates } from './provider';

export async function getRates(base: string): Promise<Rates> {
  return fetchRates(base);
}
