import { Agent, fetch as undiciFetch } from 'undici';

type Fetch = typeof fetch;

/** Failures while opening the connection: the request was never sent, so repeating it is always safe. */
const NEVER_SENT = new Set(['UND_ERR_CONNECT_TIMEOUT', 'ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'ENETUNREACH', 'EHOSTUNREACH']);
/** The connection died later: GitHub may have acted on the request, so only reads are repeated. */
const DROPPED = new Set(['ECONNRESET', 'ETIMEDOUT', 'EPIPE', 'UND_ERR_SOCKET', 'UND_ERR_HEADERS_TIMEOUT']);

function shouldRetry(err: unknown, method: string): boolean {
  const cause = (err as { cause?: { code?: string; syscall?: string } } | null)?.cause;
  if (!cause?.code) return false;
  if (NEVER_SENT.has(cause.code) || cause.syscall === 'connect') return true;
  return method === 'GET' && DROPPED.has(cause.code);
}

/** Repeats requests that failed on the network. Answers from GitHub, errors included, are returned as they are. */
export function withRetry(doFetch: Fetch, opts: { attempts?: number; delayMs?: number } = {}): Fetch {
  const attempts = opts.attempts ?? 4;
  const delayMs = opts.delayMs ?? 250;
  return async (input, init) => {
    const method = (init?.method ?? 'GET').toUpperCase();
    for (let attempt = 1; ; attempt++) {
      try {
        return await doFetch(input, init);
      } catch (err) {
        if (attempt >= attempts || !shouldRetry(err, method)) throw err;
        await new Promise((r) => setTimeout(r, delayMs * 2 ** (attempt - 1)));
      }
    }
  };
}

let agent: Agent | undefined;

/** fetch that gives up on opening a connection after 3 seconds instead of 10. */
export const githubFetch: Fetch = (input, init) => {
  agent ??= new Agent({ connect: { timeout: 3_000 } });
  return undiciFetch(input as string, { ...(init as object), dispatcher: agent }) as unknown as Promise<Response>;
};
