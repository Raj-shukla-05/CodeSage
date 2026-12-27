import { planWebhook, verifyWebhookSignature, type WebhookPlan } from '@codesage/github';
import type { FeedbackJobData, PullRequestJobData, ReplyJobData } from '@codesage/queue';

export interface WebhookDeps {
  secret: string;
  /** Records the delivery id; returns false if it was already recorded (a redelivery). */
  recordDelivery: (d: { id: string; event: string; action: string | null; installationId: number | null }) => Promise<boolean>;
  /** Forgets a delivery so GitHub's retry is processed after a failure. */
  forgetDelivery: (id: string) => Promise<void>;
  /** The linked installation, or null if no workspace has connected it. */
  findInstallation: (id: number) => Promise<{ id: number; suspendedAt: Date | null } | null>;
  deleteInstallation: (id: number) => Promise<void>;
  setSuspended: (id: number, at: Date | null) => Promise<void>;
  syncRepositories: (installationId: number, repositorySelection: string | undefined, removedRepoIds: number[]) => Promise<number>;
  /** False when the repository isn't stored for that installation. */
  hasRepository: (installationId: number, repositoryId: number) => Promise<boolean>;
  /** False once the repository used up its reviews for today. */
  allowPrReview: (job: { repositoryId: number; repoFullName: string }) => Promise<boolean>;
  enqueuePrReview: (data: PullRequestJobData) => Promise<unknown>;
  /** Whether an owner or admin switched answers on for this repository. */
  repliesEnabled: (installationId: number, repositoryId: number) => Promise<boolean>;
  /** False when this GitHub user asks too much. */
  allowQuestion: (githubUserId: number) => Promise<boolean>;
  enqueueReply: (data: ReplyJobData) => Promise<unknown>;
  enqueueFeedback: (data: FeedbackJobData, deliveryId: string) => Promise<unknown>;
  log: { info: (o: object, m: string) => void; warn: (o: object, m: string) => void };
}

export interface WebhookRequest {
  rawBody: string;
  event: string | null;
  deliveryId: string | null;
  signature: string | null;
}

export interface WebhookResult {
  status: number;
  body: { ok: boolean; result?: string; error?: string };
}

const MAX_BODY = 5 * 1024 * 1024;

/**
 * Handles one GitHub webhook delivery: verify, dedupe, act. Kept free of
 * Next.js and Prisma so it can be unit tested.
 */
export async function handleGithubWebhook(req: WebhookRequest, deps: WebhookDeps): Promise<WebhookResult> {
  if (req.rawBody.length > MAX_BODY) return { status: 413, body: { ok: false, error: 'too large' } };
  if (!verifyWebhookSignature(deps.secret, req.rawBody, req.signature)) {
    deps.log.warn({ event: req.event, deliveryId: req.deliveryId }, 'github webhook: bad signature');
    return { status: 401, body: { ok: false, error: 'bad signature' } };
  }
  if (!req.event || !req.deliveryId) return { status: 400, body: { ok: false, error: 'missing headers' } };

  let payload: unknown;
  try {
    payload = JSON.parse(req.rawBody);
  } catch {
    return { status: 400, body: { ok: false, error: 'bad json' } };
  }

  const plan = planWebhook(req.event, payload);
  const p = payload as { action?: string; installation?: { id?: number } };
  const fresh = await deps.recordDelivery({
    id: req.deliveryId,
    event: req.event,
    action: p.action ?? null,
    installationId: typeof p.installation?.id === 'number' ? p.installation.id : null,
  });
  if (!fresh) return { status: 200, body: { ok: true, result: 'duplicate' } };

  try {
    const result = await apply(plan, req.deliveryId, deps);
    deps.log.info({ event: req.event, action: p.action, deliveryId: req.deliveryId, result }, 'github webhook');
    return { status: 200, body: { ok: true, result } };
  } catch (err) {
    // Let GitHub's redelivery try again.
    await deps.forgetDelivery(req.deliveryId).catch(() => {});
    throw err;
  }
}

async function apply(plan: WebhookPlan, deliveryId: string, deps: WebhookDeps): Promise<string> {
  if (plan.kind === 'ignore') return `ignored: ${plan.reason}`;

  const installationId = plan.kind === 'review_pull_request' ? plan.job.installationId : plan.installationId;
  const inst = await deps.findInstallation(installationId);
  // Installed on GitHub but never linked to a workspace (or already removed): nothing to update.
  if (!inst) return 'ignored: installation not linked';

  switch (plan.kind) {
    case 'installation_deleted':
      await deps.deleteInstallation(installationId);
      return 'installation removed';
    case 'installation_suspended':
      await deps.setSuspended(installationId, plan.suspendedAt);
      return plan.suspendedAt ? 'installation suspended' : 'installation resumed';
    case 'sync_repositories': {
      const n = await deps.syncRepositories(installationId, plan.repositorySelection, plan.removedRepoIds);
      return `repositories synced (${n})`;
    }
    case 'review_pull_request': {
      if (inst.suspendedAt) return 'ignored: installation suspended';
      if (!(await deps.hasRepository(installationId, plan.job.repositoryId))) return 'ignored: repository not connected';
      if (!(await deps.allowPrReview(plan.job))) return 'ignored: daily review limit reached';
      await deps.enqueuePrReview({ ...plan.job, deliveryId });
      return 'pull request queued';
    }
    case 'read_feedback':
      if (inst.suspendedAt) return 'ignored: installation suspended';
      if (!(await deps.hasRepository(installationId, plan.job.repositoryId))) return 'ignored: repository not connected';
      await deps.enqueueFeedback(plan.job, deliveryId);
      return 'feedback queued';
    case 'answer_question':
      if (inst.suspendedAt) return 'ignored: installation suspended';
      if (!(await deps.repliesEnabled(installationId, plan.job.repositoryId))) return 'ignored: replies are off';
      if (!(await deps.allowQuestion(plan.authorId))) return 'ignored: too many questions';
      // Whether the author may ask is checked by the worker: it needs a call to GitHub.
      await deps.enqueueReply(plan.job);
      return 'question queued';
  }
}
