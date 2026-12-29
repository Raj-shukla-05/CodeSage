import type { Embedder } from './embed';
import type { Hit, IndexStore } from './store';

/** How far down each list we look. */
const CANDIDATES = 40;
/** Smaller = the first places count more. The usual 60 found the same number of test questions; this is the value the holdout questions were run with. */
const K = 10;

/** Merges lists by place, because their scores can't be compared (reciprocal rank fusion). */
export function mergeRanked(lists: Hit[][], limit: number): Hit[] {
  const merged = new Map<string, { hit: Hit; score: number }>();
  for (const list of lists)
    list.forEach((hit, i) => {
      const entry = merged.get(hit.id) ?? { hit, score: 0 };
      entry.score += 1 / (K + i + 1);
      merged.set(hit.id, entry);
    });
  return [...merged.values()].sort((a, b) => b.score - a.score || Number(a.hit.id) - Number(b.hit.id)).slice(0, limit).map((e) => e.hit);
}

export interface SearchDeps {
  store: Pick<IndexStore, 'byWords' | 'byMeaning'>;
  embedder: Pick<Embedder, 'question'>;
  onError: (err: unknown) => void;
}

/** The pieces of one repository that fit a question best. Without the embedding model it still searches by words. */
export async function searchCode(repositoryId: number, question: string, limit: number, { store, embedder, onError }: SearchDeps): Promise<Hit[]> {
  const meaning = async () => {
    try {
      return await store.byMeaning(repositoryId, await embedder.question(question), CANDIDATES);
    } catch (err) {
      onError(err);
      return [];
    }
  };
  return mergeRanked(await Promise.all([store.byWords(repositoryId, question, CANDIDATES), meaning()]), limit);
}
