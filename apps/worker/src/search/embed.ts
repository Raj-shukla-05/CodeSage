import { z } from 'zod';

/** Runs in Ollama on our own machine: code is never sent away to be embedded. */
export const EMBEDDING_MODEL = 'nomic-embed-text';
const DIMENSIONS = 768;

export interface Embedder {
  documents: (texts: string[]) => Promise<number[][]>;
  question: (text: string) => Promise<number[]>;
}

const answerSchema = z.object({ embeddings: z.array(z.array(z.number().finite()).length(DIMENSIONS)) });

export function createEmbedder({ baseUrl = process.env.OLLAMA_BASE_URL || 'http://localhost:11434', doFetch = fetch }: { baseUrl?: string; doFetch?: typeof fetch } = {}): Embedder {
  async function embed(input: string[], timeoutMs: number) {
    const res = await doFetch(`${baseUrl.replace(/\/$/, '')}/api/embed`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model: EMBEDDING_MODEL, input, truncate: true }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new Error(`the embedding model answered ${res.status}`);
    const { embeddings } = answerSchema.parse(await res.json());
    if (embeddings.length !== input.length) throw new Error('the embedding model left out some texts');
    return embeddings;
  }
  // The model was trained with these two prefixes.
  return {
    documents: (texts) => embed(texts.map((t) => `search_document: ${t}`), 180_000),
    // Loading the model the first time can take more than 15 seconds.
    question: async (text) => (await embed([`search_query: ${text}`], 30_000))[0]!,
  };
}
