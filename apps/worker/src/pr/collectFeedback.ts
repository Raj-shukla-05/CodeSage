import { commentHead, type DiffComment } from '@codesage/github';
import type { FeedbackJobData } from '@codesage/queue';

export interface CommentFeedback {
  commentId: number;
  category: string;
  severity: string;
  up: number;
  down: number;
  postedAt: Date;
}

export interface FeedbackDeps {
  github: {
    botLogin: string;
    reviewComments: (installationId: number, repo: string, number: number) => Promise<DiffComment[]>;
    commentVotes: (installationId: number, repo: string, commentId: number) => Promise<{ login: string; up: boolean }[]>;
    canWrite: (installationId: number, repo: string, login: string) => Promise<boolean>;
  };
  save: (feedback: CommentFeedback) => Promise<unknown>;
}

/** On a popular public repository hundreds of strangers may react; each new name costs a request. */
const MAX_VOTERS = 30;

/**
 * Reads the 👍/👎 on CodeSage's comments of one pull request and stores the totals,
 * zeros included, so we know how many comments got no reaction. Only votes by people
 * who can push count. Nothing changes its behaviour because of them yet.
 */
export async function collectFeedback(job: FeedbackJobData, deps: FeedbackDeps): Promise<number> {
  const { github: gh } = deps;
  const { installationId, repoFullName: repo, number } = job;
  const voters = new Map<string, boolean>();
  const counts = async (login: string) => {
    if (!voters.has(login)) voters.set(login, voters.size < MAX_VOTERS && (await gh.canWrite(installationId, repo, login)));
    return voters.get(login)!;
  };

  let saved = 0;
  for (const c of await gh.reviewComments(installationId, repo, number)) {
    const head = c.user?.login === gh.botLogin && !c.in_reply_to_id ? commentHead(c.body) : null;
    if (!head) continue;
    let up = 0;
    let down = 0;
    if ((c.reactions?.['+1'] ?? 0) + (c.reactions?.['-1'] ?? 0) > 0) {
      for (const vote of await gh.commentVotes(installationId, repo, c.id)) {
        if (!(await counts(vote.login))) continue;
        if (vote.up) up += 1;
        else down += 1;
      }
    }
    await deps.save({ commentId: c.id, category: head.category, severity: head.severity, up, down, postedAt: new Date(c.created_at) });
    saved += 1;
  }
  return saved;
}
