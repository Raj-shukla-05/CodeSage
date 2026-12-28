import type { AiCall, GenerateResult, PrQuestion } from '@codesage/ai';
import { cleanAnswer, cleanPatch, hideSecrets, numberPatch, replyMarker, type DiffComment, type GithubPrFile } from '@codesage/github';
import type { Logger } from '@codesage/logger';
import type { ReplyJobData } from '@codesage/queue';
import { isPermanent, type Attempt } from '../processReview';
import { selectFiles } from './files';
import { isPrivateCode } from './visibility';
import { CONFIG_FILE, ignoreMatcher, parseRepoConfig } from './repoConfig';

/** Everything the job needs, passed in so tests can fake it. */
export interface AnswerDeps {
  loadInstallation: (id: number) => Promise<{ organizationId: string; suspended: boolean } | null>;
  loadRepository: (id: number) => Promise<{ private: boolean; repliesEnabled: boolean } | null>;
  /** Counts one answer for the repository. "notice" = the limit was just reached: say so once. */
  takeQuota: (repositoryId: number) => Promise<'ok' | 'notice' | 'silent'>;
  github: {
    botLogin: string;
    /** Asks GitHub; anything but a clear "public" counts as private. */
    isPrivate: (installationId: number, repo: string) => Promise<boolean>;
    canWrite: (installationId: number, repo: string, login: string) => Promise<boolean>;
    repoFile: (installationId: number, repo: string, path: string) => Promise<string | null>;
    pullRequestFiles: (installationId: number, repo: string, number: number) => Promise<GithubPrFile[]>;
    reviewComments: (installationId: number, repo: string, number: number) => Promise<DiffComment[]>;
    ownConversation: (installationId: number, repo: string, number: number, since: string) => Promise<string[]>;
    postReply: (installationId: number, repo: string, number: number, threadId: number | null, body: string) => Promise<void>;
  };
  answer: (q: PrQuestion, opts: { privateCode: boolean; onCall: (call: AiCall) => Promise<unknown> }) => Promise<GenerateResult<{ answer: string }>>;
  saveCall: (call: AiCall, organizationId: string) => Promise<unknown>;
  log: Logger;
}

/** The start of a thread says what it is about, the end says where it stands. */
const MAX_THREAD = 10;
const MAX_COMMENT_CHARS = 2000;
const MAX_DIFF_CHARS = 60_000;

/**
 * Answers one "/codesage ..." comment. Only people who can push to the repository get
 * an answer, and only where an owner or admin switched replies on. The AI has no
 * tools: whatever a comment talks it into, all it can produce is text, and that is cleaned.
 */
export async function answerQuestion(job: ReplyJobData, attempt: Attempt, deps: AnswerDeps): Promise<'answered' | 'skipped'> {
  const { github: gh, log } = deps;
  const { installationId, repoFullName: repo, number, threadId } = job;
  const skip = (why: string) => {
    log.info({ repo, pr: number, commentId: job.commentId }, `question not answered: ${why}`);
    return 'skipped' as const;
  };

  const installation = await deps.loadInstallation(installationId);
  if (!installation || installation.suspended) return skip('installation missing or suspended');
  const repository = await deps.loadRepository(job.repositoryId);
  if (!repository?.repliesEnabled) return skip('replies are off');
  if (!(await gh.canWrite(installationId, repo, job.authorLogin))) return skip('no write access');

  // An earlier attempt may have reached GitHub without us hearing back.
  const marker = replyMarker(job.commentId);
  const comments = threadId === null ? [] : await gh.reviewComments(installationId, repo, number);
  const own = threadId === null ? await gh.ownConversation(installationId, repo, number, job.createdAt) : comments.filter((c) => c.user?.login === gh.botLogin).map((c) => c.body);
  if (own.some((body) => body.includes(marker))) return skip('already answered');

  const reply = (text: string) => {
    // The main conversation has no threads, so say which comment this is about.
    const about = threadId === null && job.commentUrl.startsWith('https://github.com/') ? `In reply to [this question](${job.commentUrl}):\n\n` : '';
    return gh.postReply(installationId, repo, number, threadId, `${about}${text}\n\n${marker}`);
  };

  if (attempt.number === 1) {
    const quota = await deps.takeQuota(job.repositoryId);
    if (quota === 'notice') await reply('CodeSage has reached today’s limit of answers for this repository. Please ask again tomorrow.').catch(() => {});
    if (quota !== 'ok') return skip('daily limit reached');
  }

  try {
    const config = parseRepoConfig(await gh.repoFile(installationId, repo, CONFIG_FILE));
    const thread = comments.filter((c) => c.id === threadId || c.in_reply_to_id === threadId);
    const files = await gh.pullRequestFiles(installationId, repo, number);
    // In a thread only the file it is about matters.
    const relevant = threadId === null ? files : files.filter((f) => f.filename === thread[0]?.path);
    const { review } = selectFiles(relevant, { isIgnored: ignoreMatcher(config.ignore), maxTotalChars: MAX_DIFF_CHARS });

    const earlier = thread.filter((c) => c.id !== job.commentId);
    const shown = earlier.length > MAX_THREAD ? [earlier[0]!, ...earlier.slice(1 - MAX_THREAD)] : earlier;
    const result = await deps.answer(
      {
        prTitle: hideSecrets(job.prTitle),
        question: hideSecrets(job.question),
        files: review.map((f) => ({ path: f.filename, numberedPatch: numberPatch(cleanPatch(f.patch ?? '', f.filename).patch) })),
        thread: shown.map((c) => ({ author: c.user?.login === gh.botLogin ? 'CodeSage (you)' : (c.user?.login ?? 'unknown'), body: hideSecrets(c.body.replace(/<!--[\s\S]*?-->/g, '')).trim().slice(0, MAX_COMMENT_CHARS) })),
      },
      {
        privateCode: await isPrivateCode(repository.private, () => gh.isPrivate(installationId, repo), log),
        onCall: (call) => deps.saveCall(call, installation.organizationId).catch((err) => log.warn({ err: String(err) }, 'could not save the AI call')),
      },
    );
    const text = cleanAnswer(result.object.answer);
    if (!text) throw new Error('the answer was empty');
    await reply(text);
    log.info({ repo, pr: number, commentId: job.commentId, model: result.model, ms: result.durationMs }, 'question answered');
    return 'answered';
  } catch (err) {
    const last = isPermanent(err) || attempt.number >= attempt.max;
    log.error({ repo, pr: number, attempt: attempt.number, err: err instanceof Error ? err.message : String(err) }, last ? 'answering failed' : 'answering failed, will retry');
    if (!last) throw err;
    // Someone is waiting: silence would look like CodeSage ignored them.
    await reply('Sorry, I couldn’t answer this right now. Please ask again in a few minutes.').catch(() => {});
    return 'skipped';
  }
}
