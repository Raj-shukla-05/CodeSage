import { describe, expect, it, vi } from 'vitest';
import { withRetry } from '../src/http';

const failure = (code: string, syscall?: string) => Object.assign(new TypeError('fetch failed'), { cause: { code, syscall } });
const setup = (...results: (Error | Response)[]) => {
  const fetch = vi.fn(async () => {
    const r = results.length > 1 ? results.shift()! : results[0];
    if (r instanceof Error) throw r;
    return r;
  });
  return { fetch, retrying: withRetry(fetch as unknown as typeof globalThis.fetch, { delayMs: 0 }) };
};
const ok = () => new Response('ok');

describe('withRetry', () => {
  it('repeats any request whose connection never opened', async () => {
    const t = setup(failure('UND_ERR_CONNECT_TIMEOUT'), failure('ETIMEDOUT', 'connect'), ok());
    expect((await t.retrying('https://x', { method: 'POST' })).status).toBe(200);
    expect(t.fetch).toHaveBeenCalledTimes(3);
  });

  it('never repeats a write that may have reached GitHub', async () => {
    const t = setup(failure('ECONNRESET'), ok());
    await expect(t.retrying('https://x', { method: 'POST' })).rejects.toThrow('fetch failed');
    expect(t.fetch).toHaveBeenCalledTimes(1);
    const read = setup(failure('ECONNRESET'), ok());
    expect((await read.retrying('https://x')).status).toBe(200);
  });

  it('gives up after 4 attempts and passes HTTP errors through', async () => {
    const t = setup(failure('UND_ERR_CONNECT_TIMEOUT'));
    await expect(t.retrying('https://x')).rejects.toThrow('fetch failed');
    expect(t.fetch).toHaveBeenCalledTimes(4);
    const e = setup(new Response('', { status: 500 }));
    expect((await e.retrying('https://x')).status).toBe(500);
    expect(e.fetch).toHaveBeenCalledTimes(1);
  });
});
