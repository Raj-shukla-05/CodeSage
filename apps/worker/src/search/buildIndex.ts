import type { Logger } from '@codesage/logger';
import type { Attempt } from '../processReview';
import { CONFIG_FILE, parseRepoConfig } from '../pr/repoConfig';
import { EMBEDDING_MODEL, type Embedder } from './embed';
import { embeddingText, type Piece, type SplitInput } from './pieces';
import type { IndexStore } from './store';

/** Everything the job needs, passed in so tests can fake it. */
export interface BuildDeps {
  loadRepository: (id: number) => Promise<{ installationId: number; fullName: string; defaultBranch: string; suspended: boolean } | null>;
  github: {
    /** Asks GitHub; anything but a clear "public" counts as private. */
    isPrivate: (installationId: number, repo: string) => Promise<boolean>;
    branchHead: (installationId: number, repo: string, branch: string) => Promise<string>;
    repoFile: (installationId: number, repo: string, path: string) => Promise<string | null>;
    repoArchive: (installationId: number, repo: string, ref: string) => Promise<Uint8Array | null>;
  };
  split: (input: SplitInput) => Promise<Piece[]>;
  store: IndexStore;
  embedder: Pick<Embedder, 'documents'>;
  maxPieces: number;
  log: Logger;
}

const BATCH = 16;

/**
 * Builds or updates the searchable copy of a repository. Searching by words works as soon as the
 * pieces are saved; the embeddings follow, and a stopped job goes on where it was.
 */
export async function buildIndex(repositoryId: number, attempt: Pick<Attempt, 'number' | 'max'>, deps: BuildDeps): Promise<'done' | 'skipped' | 'failed'> {
  const { github: gh, store, log } = deps;
  const repo = await deps.loadRepository(repositoryId);
  if (!repo || repo.suspended) return 'skipped';
  const { installationId, fullName } = repo;

  let saved = false;
  try {
    if (await gh.isPrivate(installationId, fullName)) {
      await store.remove(repositoryId);
      log.info({ repo: fullName }, 'not indexed: the repository is private');
      return 'skipped';
    }
    await store.start(repositoryId);
    const tooLarge = async (why: string) => {
      await store.fail(repositoryId, why);
      return 'failed' as const;
    };
    const commit = await gh.branchHead(installationId, fullName, repo.defaultBranch);
    const current = await store.current(repositoryId);
    if (current?.commit !== commit || current.model !== EMBEDDING_MODEL) {
      const archive = await gh.repoArchive(installationId, fullName, commit);
      if (!archive) return await tooLarge('The repository is too large.');
      const { ignore } = parseRepoConfig(await gh.repoFile(installationId, fullName, CONFIG_FILE));
      const pieces = await deps.split({ archive, ignore });
      if (pieces.length > deps.maxPieces) return await tooLarge(`The repository is too large: ${pieces.length} pieces of code, the limit is ${deps.maxPieces}.`);
      if (!(await store.replace(repositoryId, commit, EMBEDDING_MODEL, pieces))) return 'skipped';
      log.info({ repo: fullName, commit, pieces: pieces.length }, 'code index saved');
    } else await store.ready(repositoryId);
    saved = true;

    let embedded = 0;
    // Counted, so that a piece that somehow stays without an embedding can't keep the job going forever.
    for (let round = 0; round * BATCH <= deps.maxPieces; round++) {
      const batch = await store.withoutEmbedding(repositoryId, BATCH);
      if (!batch.length) break;
      const vectors = await deps.embedder.documents(batch.map(embeddingText));
      await store.saveEmbeddings(repositoryId, batch.map((p, i) => ({ hash: p.hash, embedding: vectors[i]! })));
      embedded += batch.length;
    }
    // Someone may have clicked "update" meanwhile. The queue ignores that while this job runs, but the page shows "building".
    await store.ready(repositoryId);
    log.info({ repo: fullName, embedded }, 'code index complete');
    return 'done';
  } catch (err) {
    // Once the pieces are saved, searching by words works: that is not a failed index.
    if (saved) await store.ready(repositoryId).catch(() => {});
    else if (attempt.number >= attempt.max) await store.fail(repositoryId, 'Reading the repository did not work. Please try again.').catch(() => {});
    throw err;
  }
}
