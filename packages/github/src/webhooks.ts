import { createHmac, timingSafeEqual } from 'node:crypto';
import { parseQuestion } from './chat';
import { hideSecrets } from './secrets';

/**
 * Checks GitHub's `X-Hub-Signature-256` header: an HMAC-SHA256 of the exact
 * request body, keyed with the webhook secret. Constant-time compare.
 */
export function verifyWebhookSignature(secret: string, rawBody: string | Buffer, header: string | null | undefined): boolean {
  if (!secret || !header || !header.startsWith('sha256=')) return false;
  const expected = Buffer.from(createHmac('sha256', secret).update(rawBody).digest('hex'), 'utf8');
  const given = Buffer.from(header.slice('sha256='.length), 'utf8');
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Pull request actions that mean "there is new code to review". */
export const PR_REVIEW_ACTIONS = ['opened', 'reopened', 'synchronize', 'ready_for_review'] as const;

export interface PullRequestJob {
  installationId: number;
  repositoryId: number;
  repoFullName: string;
  number: number;
  headSha: string;
  baseSha: string;
  title: string;
  authorLogin: string;
  action: string;
}

/** Someone asked "/codesage ..." on a pull request. */
export interface QuestionJob {
  installationId: number;
  repositoryId: number;
  repoFullName: string;
  number: number;
  prTitle: string;
  commentId: number;
  commentUrl: string;
  createdAt: string;
  /** First comment of the thread on the diff; null for the main conversation. */
  threadId: number | null;
  question: string;
  authorLogin: string;
}

/** A pull request whose 👍/👎 should be read. GitHub sends no event for reactions. */
export interface FeedbackJob {
  installationId: number;
  repositoryId: number;
  repoFullName: string;
  number: number;
}

/** What a webhook delivery asks us to do. The web route carries it out. */
export type WebhookPlan =
  | { kind: 'ignore'; reason: string }
  | { kind: 'installation_deleted'; installationId: number }
  | { kind: 'installation_suspended'; installationId: number; suspendedAt: Date | null }
  | { kind: 'sync_repositories'; installationId: number; repositorySelection?: string; removedRepoIds: number[] }
  | { kind: 'review_pull_request'; job: PullRequestJob }
  | { kind: 'read_feedback'; installationId: number; job: FeedbackJob }
  | { kind: 'answer_question'; installationId: number; authorId: number; job: QuestionJob };

// Loose payload shape; only the fields we read.
interface Payload {
  action?: string;
  installation?: { id?: number; suspended_at?: string | null; repository_selection?: string };
  repository_selection?: string;
  repositories_removed?: { id: number }[];
  repository?: { id?: number; full_name?: string };
  pull_request?: {
    number?: number;
    draft?: boolean;
    state?: string;
    title?: string;
    user?: { login?: string };
    head?: { sha?: string };
    base?: { sha?: string };
  };
  issue?: { number?: number; title?: string; state?: string; pull_request?: object };
  comment?: { id?: number; in_reply_to_id?: number; body?: string; html_url?: string; created_at?: string; user?: { login?: string; id?: number; type?: string } };
}

/** Both kinds of pull request comment: in the main conversation, and on the diff. */
function planComment(p: Payload, installationId: number, onDiff: boolean): WebhookPlan {
  const ignore = (reason: string): WebhookPlan => ({ kind: 'ignore', reason });
  const { comment, repository } = p;
  const pr = onDiff ? p.pull_request : p.issue;
  // Edits don't count: a question is answered once, as it was asked.
  if (p.action !== 'created') return ignore(`comment.${p.action}`);
  if (!onDiff && !p.issue?.pull_request) return ignore('comment on an issue');
  // Bots never get an answer, ourselves included: two bots could talk forever.
  if (comment?.user?.type !== 'User') return ignore('comment by a bot');
  const question = parseQuestion(comment.body ?? '');
  if (question === null) return ignore('comment without a question');
  if (pr?.state !== 'open') return ignore('not open');
  if (!repository?.id || !repository.full_name || !pr.number || !comment.id || !comment.user.login || !comment.user.id) return ignore('incomplete comment');
  return {
    kind: 'answer_question',
    installationId,
    authorId: comment.user.id,
    job: {
      installationId,
      repositoryId: repository.id,
      repoFullName: repository.full_name,
      number: pr.number,
      // Both are kept in the queue, so secrets are taken out first.
      prTitle: hideSecrets(pr.title ?? ''),
      commentId: comment.id,
      commentUrl: comment.html_url ?? '',
      createdAt: comment.created_at ?? new Date().toISOString(),
      threadId: onDiff ? (comment.in_reply_to_id ?? comment.id) : null,
      question: hideSecrets(question),
      authorLogin: comment.user.login,
    },
  };
}

/** Turns a verified delivery (`X-GitHub-Event` + JSON body) into a plan. Pure. */
export function planWebhook(event: string, payload: unknown): WebhookPlan {
  const p = (payload ?? {}) as Payload;
  const installationId = p.installation?.id;
  if (event === 'ping') return { kind: 'ignore', reason: 'ping' };
  if (typeof installationId !== 'number') return { kind: 'ignore', reason: 'no installation' };

  switch (event) {
    case 'installation':
      if (p.action === 'deleted') return { kind: 'installation_deleted', installationId };
      if (p.action === 'suspend') return { kind: 'installation_suspended', installationId, suspendedAt: new Date(p.installation?.suspended_at ?? Date.now()) };
      if (p.action === 'unsuspend') return { kind: 'installation_suspended', installationId, suspendedAt: null };
      // 'created' is linked to a workspace by the browser callback, not here.
      return { kind: 'ignore', reason: `installation.${p.action}` };

    case 'installation_repositories':
      return {
        kind: 'sync_repositories',
        installationId,
        repositorySelection: p.repository_selection ?? p.installation?.repository_selection,
        removedRepoIds: (p.repositories_removed ?? []).map((r) => r.id),
      };

    case 'pull_request': {
      const pr = p.pull_request;
      if (p.action === 'closed' && p.repository?.id && p.repository.full_name && pr?.number) {
        return { kind: 'read_feedback', installationId, job: { installationId, repositoryId: p.repository.id, repoFullName: p.repository.full_name, number: pr.number } };
      }
      if (!PR_REVIEW_ACTIONS.includes(p.action as (typeof PR_REVIEW_ACTIONS)[number])) return { kind: 'ignore', reason: `pull_request.${p.action}` };
      if (!pr || !p.repository?.id || !pr.number || !pr.head?.sha) return { kind: 'ignore', reason: 'incomplete pull_request' };
      if (pr.draft) return { kind: 'ignore', reason: 'draft' };
      if (pr.state && pr.state !== 'open') return { kind: 'ignore', reason: 'not open' };
      return {
        kind: 'review_pull_request',
        job: {
          installationId,
          repositoryId: p.repository.id,
          repoFullName: p.repository.full_name ?? '',
          number: pr.number,
          headSha: pr.head.sha,
          baseSha: pr.base?.sha ?? '',
          title: hideSecrets(pr.title ?? ''),
          authorLogin: pr.user?.login ?? '',
          action: p.action!,
        },
      };
    }

    case 'issue_comment':
      return planComment(p, installationId, false);
    case 'pull_request_review_comment':
      return planComment(p, installationId, true);

    default:
      return { kind: 'ignore', reason: event };
  }
}
