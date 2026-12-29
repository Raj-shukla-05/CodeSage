import type { AiCall } from '@codesage/ai';
import type { Logger } from '@codesage/logger';
import { isPermanent, type Attempt } from '../processReview';
import type { AnswerDeps, AnswerStep, RepoAnswer } from './answer';
import type { Source } from './citations';
import type { IndexStore } from './store';

export interface QuestionRow {
  status: string;
  question: string;
  organizationId: string;
  repositoryId: number;
  repository: { fullName: string; installationId: number; organizationId: string; suspended: boolean };
}

export interface QuestionUpdate {
  status?: 'running' | 'done' | 'failed';
  step?: AnswerStep | null;
  answer?: string;
  sources?: Source[];
  commit?: string;
  error?: string;
  finishedAt?: Date;
}

/** Everything the job needs, passed in so tests can fake it. */
export interface QuestionDeps {
  load: (id: string) => Promise<QuestionRow | null>;
  update: (id: string, data: QuestionUpdate) => Promise<unknown>;
  /** Asks GitHub; anything but a clear "public" counts as private. */
  isPrivate: (installationId: number, repo: string) => Promise<boolean>;
  store: Pick<IndexStore, 'current' | 'remove'>;
  answer: (repositoryId: number, question: string, opts: Pick<AnswerDeps, 'onCall' | 'onStep'>) => Promise<RepoAnswer>;
  saveCall: (call: AiCall, organizationId: string) => Promise<unknown>;
  log: Logger;
}

/** Answers one question from /app/ask. GitHub is asked every time whether the repository is still public: free AI models see the code. */
export async function answerRepoQuestion(id: string, attempt: Pick<Attempt, 'number' | 'max'>, deps: QuestionDeps): Promise<'done' | 'skipped' | 'failed'> {
  const { store, log } = deps;
  const row = await deps.load(id);
  if (!row || row.status === 'done' || row.status === 'failed') return 'skipped';
  const { repositoryId, repository: repo } = row;
  const fail = async (error: string) => {
    await deps.update(id, { status: 'failed', step: null, error, finishedAt: new Date() });
    return 'failed' as const;
  };

  try {
    if (repo.organizationId !== row.organizationId || repo.suspended) return await fail('This repository is no longer connected to the workspace.');
    await deps.update(id, { status: 'running', step: 'searching' });
    if (await deps.isPrivate(repo.installationId, repo.fullName)) {
      await store.remove(repositoryId);
      return await fail('This repository is private now. Questions only work for public repositories, so its search index was deleted.');
    }
    const commit = (await store.current(repositoryId))?.commit;
    if (!commit) return await fail('This repository has no search index. Build it first, then ask again.');

    const warn = (what: string) => (err: unknown) => log.warn({ err: err instanceof Error ? err.message : String(err) }, what);
    const { found, asked, looked } = await deps.answer(repositoryId, row.question, {
      onCall: (call) => deps.saveCall(call, row.organizationId).catch(warn('could not save the AI call')),
      onStep: (step) => deps.update(id, { step }).catch(warn('could not save the progress')),
    });
    // The lines belong to one version. If it was replaced meanwhile, the links would point to the wrong places.
    if ((await store.current(repositoryId))?.commit !== commit) throw new Error('the index changed while answering');

    await deps.update(id, { status: 'done', step: null, commit, ...(found && { answer: found.answer, sources: found.sources }), finishedAt: new Date() });
    log.info({ repo: repo.fullName, found: Boolean(found), asked, looks: looked.length }, 'repository question answered');
    return 'done';
  } catch (err) {
    const last = isPermanent(err) || attempt.number >= attempt.max;
    log.error({ repo: repo.fullName, attempt: attempt.number, err: err instanceof Error ? err.message : String(err) }, last ? 'repository question failed' : 'repository question failed, will retry');
    if (!last) throw err;
    return fail('This didn’t work right now. Please ask again in a few minutes.');
  }
}
