import { applyVerdicts, checkReports, onlyIn, reviewPullRequest, type AiCall, type GenerateResult, type PrFinding, type PrReviewInput, type PrReviewOutput, type ProviderId, type Report, type ResolvedModel, type ReviewPreferences, type Verdict, type Verdicts } from '@codesage/ai';
import type { GatedFinding, GateResult } from './gate';

type OnCall = (call: AiCall) => Promise<void>;

/** Another model that reviews too, and the main model judging what only that one found. */
export interface SecondReviewer {
  /** Provider of the main model. When a backup did the main review, there is nobody to do the judging. */
  mainProvider: ProviderId;
  review: (input: PrReviewInput, opts: { preferences: ReviewPreferences | null; onCall: OnCall; check: (review: PrReviewOutput) => Verdict }) => Promise<GenerateResult<PrReviewOutput>>;
  judge: (input: PrReviewInput, made: Report[], reports: Report[], onCall: OnCall) => Promise<Verdicts>;
}

/** Null when there is no second model, or it is the main one's own provider. */
export function createSecondReviewer(main: ResolvedModel | undefined, second: ResolvedModel | null): SecondReviewer | null {
  if (!main || !second || main.provider === second.provider) return null;
  return {
    mainProvider: main.provider,
    // Only public code gets here (see askSecondReviewer), so a free model is fine.
    review: (input, opts) => reviewPullRequest(input, { ...opts, models: [second], escalation: null }),
    judge: (input, made, reports, onCall) => checkReports(main, input, made, reports, onCall),
  };
}

export interface SecondOpinion {
  /** What the main model approved, with its severity. */
  approved: GatedFinding[];
  /** The model that reviewed too; null when it didn't run or its findings couldn't be judged. */
  model: string | null;
  /** Why not. */
  skipped: string | null;
}

export interface AskInput {
  reviewer: SecondReviewer | null;
  /** The review waits for someone to publish it. */
  preview: boolean;
  /** What our database says. It can be out of date, so a public repository is looked up on GitHub too. */
  storedPrivate: boolean;
  isPrivate: () => Promise<boolean>;
  mainReview: { provider: ProviderId; kept: GatedFinding[] };
  input: PrReviewInput;
  preferences: ReviewPreferences | null;
  gate: (findings: PrFinding[]) => GateResult;
  check: (review: PrReviewOutput) => Verdict;
  onCall: OnCall;
  onError: (err: unknown) => void;
}

/** Never throws: without a second opinion the normal review goes ahead. */
export async function askSecondReviewer(a: AskInput): Promise<SecondOpinion> {
  const skip = (skipped: string): SecondOpinion => ({ approved: [], model: null, skipped });
  if (a.storedPrivate) return skip('this repository is private');
  if (!a.preview) return skip('reviews are posted automatically here');
  if (!a.reviewer) return skip('it is not set up on this server');
  if (a.mainReview.provider !== a.reviewer.mainProvider) return skip('a backup model did the main review');
  let step = 'could not check whether this repository is public';
  try {
    if (await a.isPrivate()) return skip('this repository is private');
    step = 'it was unavailable, over its limit, or the pull request was too large for it';
    const second = await a.reviewer.review(a.input, { preferences: a.preferences, onCall: a.onCall, check: a.check });
    const made = a.mainReview.kept;
    const reports = onlyIn(a.gate(second.object.findings).kept, made);
    step = 'its findings could not be checked';
    const verdicts = reports.length ? await a.reviewer.judge(a.input, made, reports, a.onCall) : [];
    return { approved: applyVerdicts(reports, verdicts).approved, model: second.model, skipped: null };
  } catch (err) {
    a.onError(err);
    return skip(step);
  }
}
