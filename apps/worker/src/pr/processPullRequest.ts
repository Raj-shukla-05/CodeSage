import type { AiCall, GenerateResult, PrFinding, PrReviewInput, PrReviewOutput, ReviewPreferences, Verdict } from '@codesage/ai';
import { hideSecrets, isAlreadyReported, issuesCheck, numberPatch, parsePatch, postDraft, reviewMarker, type GithubPrFile, type GithubReviewInput, type ParsedPatch, type PostedComment, type ReviewDraft } from '@codesage/github';
import type { Logger } from '@codesage/logger';
import type { PullRequestJobData } from '@codesage/queue';
import { reviewDoneNotification, reviewFailedNotification, reviewPreviewNotification, type NotificationInput } from '@codesage/notify';
import { applyQualityGate, checkFindings, type GatedFinding } from './gate';
import { selectFiles } from './files';
import { reviewNotes, summaryBody, toReviewComment } from './format';
import { sinceLastReview } from './incremental';
import { CONFIG_FILE, ignoreMatcher, mergePreferences, parseRepoConfig } from './repoConfig';
import { askSecondReviewer, type SecondReviewer } from './secondReviewer';
import type { FindAdvisories } from './osv';
import { checkCode, type LintFiles } from './lint';
import { checkPackages } from './packages';
import { readRelated, type AnalyseArchive } from './related';
import { limitScan, repeatsScan, scanSecrets, type ScanFinding } from './scan';
import { isPrivateCode } from './visibility';
import { isPermanent, PermanentReviewError, recordCall, type Attempt } from '../processReview';

export const CHECK_NAME = 'CodeSage';

/** Everything the job needs, passed in so tests can fake it. */
export interface PrDeps {
  loadInstallation: (id: number) => Promise<{ organizationId: string; installedById: string | null; suspended: boolean } | null>;
  loadRepository: (id: number) => Promise<{ private: boolean; reviewMode: string; secondReviewer: boolean } | null>;
  loadPreferences: (organizationId: string) => Promise<ReviewPreferences | null>;
  /** Creates the review row for this PR commit, or returns the existing one (job retries). */
  upsertReview: (externalId: string, data: Record<string, unknown>) => Promise<{ id: string; status: string }>;
  updateReview: (id: string, data: Record<string, unknown>) => Promise<unknown>;
  /** Commit of the newest review of this pull request that is on GitHub. Unpublished previews don't count: their findings would be lost. */
  lastPostedSha: (job: PullRequestJobData, organizationId: string) => Promise<string | null>;
  github: {
    pullRequestHead: (installationId: number, repo: string, number: number) => Promise<string>;
    /** Asks GitHub; anything but a clear "public" counts as private. */
    isPrivate: (installationId: number, repo: string) => Promise<boolean>;
    changesSince: (installationId: number, repo: string, base: string, head: string) => Promise<GithubPrFile[] | null>;
    mergeBase: (installationId: number, repo: string, base: string, head: string) => Promise<string>;
    fileAt: (installationId: number, repo: string, path: string, ref: string) => Promise<string | null>;
    /** The repository at one commit as .tar.gz; null when it is too large. */
    repoArchive: (installationId: number, repo: string, ref: string) => Promise<Uint8Array | null>;
    /** A file on the default branch; null when it doesn't exist. */
    repoFile: (installationId: number, repo: string, path: string) => Promise<string | null>;
    pullRequestFiles: (installationId: number, repo: string, number: number) => Promise<GithubPrFile[]>;
    ownReviewComments: (installationId: number, repo: string, number: number) => Promise<PostedComment[]>;
    createReview: (installationId: number, repo: string, number: number, review: GithubReviewInput) => Promise<{ html_url: string }>;
    createCheckRun: (installationId: number, repo: string, headSha: string, name: string) => Promise<number>;
    completeCheckRun: (
      installationId: number,
      repo: string,
      id: number,
      r: { conclusion: 'success' | 'neutral' | 'failure'; title: string; summary: string; detailsUrl?: string },
    ) => Promise<void>;
  };
  runReview: (input: PrReviewInput, opts: { preferences: ReviewPreferences | null; privateCode: boolean; onCall: (call: AiCall) => Promise<void>; check: (review: PrReviewOutput) => Verdict }) => Promise<GenerateResult<PrReviewOutput>>;
  /** Used where repositories switched it on; null when this server has no second model. */
  secondReviewer: SecondReviewer | null;
  /** Known security holes of packages. Sends their names and versions out, so it is only used for public repositories. */
  findAdvisories: FindAdvisories;
  /** Runs the linters. They stay on this machine, so private code is fine. */
  lint: LintFiles;
  /** Finds code outside the pull request that belongs to its changes. Works on this machine and keeps nothing. */
  analyse: AnalyseArchive;
  /** Saves what one AI call used and cost */
  saveCall: (call: AiCall, review: { id: string; organizationId: string }) => Promise<unknown>;
  notify: (n: NotificationInput) => Promise<unknown>;
  log: Logger;
  /** Public URL of the web app, for "Open in CodeSage" links. */
  appUrl?: string;
  maxComments?: number;
}

/** The pull request moved on (or GitHub's answer lags behind the push): its files aren't the ones this job is about. */
class HeadMovedError extends Error {}

const warn = (log: Logger, msg: string) => (err: unknown) => {
  log.warn({ err: err instanceof Error ? err.message : String(err) }, msg);
  return null;
};

/**
 * Reviews one pull request at one commit: fetch the diff, ask the AI, keep only
 * findings that pass the quality gate, and save it as a CodeSage review. Then post
 * one GitHub review + a Check, or in preview mode leave GitHub untouched until
 * someone publishes it. Safe to retry: the row is reused and comments already
 * on the PR aren't posted again.
 */
export async function processPullRequest(jobId: string, job: PullRequestJobData, attempt: Attempt, deps: PrDeps): Promise<'done' | 'skipped'> {
  const { log } = deps;
  const { installationId, repoFullName: repo, number, headSha } = job;
  const label = `${repo} #${number}`;
  const title = hideSecrets(job.title);

  const installation = await deps.loadInstallation(installationId);
  if (!installation || installation.suspended) {
    log.info({ repo, pr: number }, 'installation missing or suspended, skipping');
    return 'skipped';
  }
  const repository = await deps.loadRepository(job.repositoryId);
  if (!repository) {
    log.info({ repo, pr: number }, 'repository no longer linked, skipping');
    return 'skipped';
  }

  // Only an explicit 'auto' may post; anything else waits for approval.
  let preview = repository.reviewMode !== 'auto';

  const row = await deps.upsertReview(jobId, {
    organizationId: installation.organizationId,
    userId: installation.installedById,
    source: 'github_pr',
    language: 'diff',
    originalCode: '',
    repoFullName: repo,
    prNumber: number,
    prTitle: title.slice(0, 300),
    headSha,
  });
  if (row.status === 'done') {
    log.info({ repo, pr: number }, 'this commit was already reviewed, skipping');
    return 'skipped';
  }
  await deps.updateReview(row.id, { status: 'running', startedAt: new Date(), attempts: attempt.number, error: null });
  const detailsUrl = deps.appUrl ? `${deps.appUrl.replace(/\/$/, '')}/review/${row.id}` : undefined;
  const tell = (n: Omit<NotificationInput, 'userId' | 'organizationId'>) =>
    installation.installedById
      ? deps.notify({ ...n, userId: installation.installedById, organizationId: installation.organizationId }).catch(warn(log, 'could not create notification'))
      : Promise.resolve(null);

  let checkId: number | null = null;
  const finishCheck = (r: { conclusion: 'success' | 'neutral' | 'failure'; title: string; summary: string }) =>
    checkId ? deps.github.completeCheckRun(installationId, repo, checkId, { ...r, detailsUrl }).catch(warn(log, 'could not complete check run')) : null;

  try {
    // Read from the default branch, so a pull request can't change the rules for its own review.
    // If this fails, the job is retried: guessing "no file" could post what should have waited.
    const config = parseRepoConfig(await deps.github.repoFile(installationId, repo, CONFIG_FILE).then((text) => text && hideSecrets(text, CONFIG_FILE)));
    preview ||= config.forcePreview;
    // A failing Check must never stop the review itself.
    if (!preview) checkId = await deps.github.createCheckRun(installationId, repo, headSha, CHECK_NAME).catch(warn(log, 'could not create check run'));

    // From here on nobody sees a secret: not the AI, the database, the logs or GitHub. If this fails, so does the review.
    const isIgnored = ignoreMatcher(config.ignore);
    const { files, ...secrets } = scanSecrets(await deps.github.pullRequestFiles(installationId, repo, number), isIgnored);
    // GitHub lists the files of the newest commit, whichever that is. Checked after reading them, so they can't change in between.
    const head = await deps.github.pullRequestHead(installationId, repo, number);
    if (head !== headSha) throw new HeadMovedError(`pull request is at ${head.slice(0, 7)}, not ${headSha.slice(0, 7)}`);

    const lastSha = await deps.lastPostedSha(job, installation.organizationId);
    const changes = lastSha && lastSha !== headSha ? await deps.github.changesSince(installationId, repo, lastSha, headSha) : null;
    const since = lastSha && changes ? sinceLastReview(lastSha, changes) : null;

    const { review: toReview, skipped } = selectFiles(files, { isIgnored, isUrgent: since?.hasNew });
    const askGithub = () => deps.github.isPrivate(installationId, repo);
    let visibility: Promise<boolean> | undefined;
    const isPrivate = () => (visibility ??= isPrivateCode(repository.private, askGithub, log));
    // Never throws, and takes a few seconds: runs while the packages are checked.
    const reading = readRelated({
      files: toReview,
      changedPaths: files.map((f) => f.filename),
      ignore: config.ignore,
      isPrivate,
      download: () => deps.github.repoArchive(installationId, repo, headSha),
      analyse: deps.analyse,
      onError: warn(log, 'could not read related code, reviewing without'),
    });
    let base: Promise<string> | undefined;
    const packages = await checkPackages({
      files,
      isIgnored,
      isPrivate,
      read: async (path) => {
        const before = await (base ??= deps.github.mergeBase(installationId, repo, job.baseSha, headSha));
        return { before: await deps.github.fileAt(installationId, repo, path, before), after: await deps.github.fileAt(installationId, repo, path, headSha) };
      },
      findAdvisories: deps.findAdvisories,
      onError: warn(log, 'could not check packages, reviewing without'),
    });
    const extra = [...config.notes, ...secrets.notes, ...packages.notes];
    if (files.some((f) => f.filename === CONFIG_FILE)) extra.push(`Changes to \`${CONFIG_FILE}\` count only once they are on the default branch`);
    const numbered = toReview.map((f) => ({ path: f.filename, numberedPatch: numberPatch(f.patch), whole: f.status === 'added' }));
    const diffText = numbered.map((f) => `--- ${f.path}\n${f.numberedPatch}`).join('\n\n').slice(0, 200_000);

    const found = [...secrets.findings, ...packages.findings];

    if (toReview.length === 0 && found.length === 0 && packages.listed.length === 0) {
      const explanation = 'No reviewable source changes (only deleted, ignored, generated, binary or lock files).';
      await deps.updateReview(row.id, { status: 'done', finishedAt: new Date(), explanation, originalCode: diffText, notes: reviewNotes({ reviewedFiles: 0, skipped, extra }) });
      await finishCheck({ conclusion: 'success', title: 'Nothing to review', summary: explanation });
      log.info({ repo, pr: number, skipped: skipped.length }, 'no reviewable files');
      return 'done';
    }

    // If this fails, the job is retried: guessing "no comments yet" would post repeats.
    const posted = await deps.github.ownReviewComments(installationId, repo, number);

    const preferences = mergePreferences(await deps.loadPreferences(installation.organizationId), config);
    const patches = new Map<string, ParsedPatch>(toReview.map((f) => [f.filename, parsePatch(f.patch)]));
    const { related, notes: relatedNotes } = await reading;
    extra.push(...relatedNotes);
    const input: PrReviewInput = { title, files: since ? numbered.map((f) => ({ ...f, newLines: since.ranges(f.path) })) : numbered, related };
    const onCall = (call: AiCall) => recordCall(deps, call, { id: row.id, organizationId: installation.organizationId });
    const check = (review: PrReviewOutput) => checkFindings(review.findings, patches);
    const filter = (findings: PrFinding[], isScanned = (f: GatedFinding) => repeatsScan(f, found)) =>
      applyQualityGate(findings, patches, { maxComments: deps.maxComments ?? 10, isScanned, isReported: (f) => isAlreadyReported(toReviewComment(f), posted), isNew: since?.isNew });
    // Never throws, and takes a few seconds to start: runs while the AI is busy.
    const linting = checkCode({
      files: toReview,
      read: (path) => deps.github.fileAt(installationId, repo, path, headSha),
      lint: deps.lint,
      onError: warn(log, 'linters failed, reviewing without'),
    });
    // Passwords in a settings file or a lockfile are worth a review even when there is no code for the AI.
    const ai = toReview.length ? await deps.runReview(input, { preferences, privateCode: await isPrivate(), onCall, check }) : null;
    const summary = ai?.object.summary ?? 'There is no code to review in this pull request, but the security scan found something.';

    const linted = await linting;
    found.push(...linted.findings);
    extra.push(...linted.notes);

    let gate = filter(ai?.object.findings ?? []);
    if (ai && repository.secondReviewer) {
      const second = await askSecondReviewer({
        reviewer: deps.secondReviewer,
        preview,
        storedPrivate: repository.private,
        isPrivate: askGithub,
        // With what a scanner reports in its place: those problems are known too.
        mainReview: { provider: ai.provider, kept: filter(ai.object.findings, () => false).kept },
        input,
        preferences,
        gate: (findings) => filter(findings),
        check,
        onCall,
        onError: warn(log, 'second reviewer failed, using the normal review'),
      });
      if (second.approved.length) gate = filter([...ai.object.findings, ...second.approved]);
      const added = gate.kept.filter((f) => second.approved.some((s) => s.fingerprint === f.fingerprint)).length;
      extra.push(second.model ? `Second reviewer (${second.model}): ${added ? `added ${added} issue${added === 1 ? '' : 's'}` : 'nothing to add'}` : `Second reviewer not used: ${second.skipped}`);
    }
    const rejectedAs = (reason: string) => gate.rejected.filter((r) => r.reason === reason).length;
    const alreadyPosted = rejectedAs('already_posted');
    const oldCode = rejectedAs('old_code');
    const filteredOut = gate.rejected.length - alreadyPosted - oldCode - rejectedAs('duplicate') - rejectedAs('scanned');
    const isPosted = (f: ScanFinding) => isAlreadyReported(toReviewComment(f), posted);
    const scan = limitScan(found.filter((f) => !isPosted(f)));
    if (scan.note) extra.push(scan.note);
    const alreadyReported = alreadyPosted + found.filter(isPosted).length;
    const kept = [...scan.shown, ...gate.kept];

    const notes = reviewNotes({ reviewedFiles: toReview.length, skipped, filteredOut, overCap: gate.overCap, since: since?.sha, oldCode, extra });
    const summaryInput = {
      summary,
      findings: kept,
      packages: packages.listed,
      notes,
      alreadyPosted: alreadyReported,
      model: ai?.model ?? null,
      detailsUrl,
    };

    const marker = `\n${reviewMarker(row.id)}`;
    const checkRun = { ...issuesCheck([...kept, ...packages.listed].map((f) => f.severity), alreadyReported), summary };
    const draft: ReviewDraft = {
      repositoryId: job.repositoryId,
      headSha,
      body: summaryBody(summaryInput) + marker,
      fallbackBody: summaryBody({ ...summaryInput, inlineFallback: kept }) + marker,
      comments: kept.map(toReviewComment),
      check: { ...checkRun, detailsUrl },
      alreadyReported,
      listed: packages.listed.map((p) => p.severity),
    };
    const githubUrl = preview
      ? null
      : await postDraft(draft, (r) => deps.github.createReview(installationId, repo, number, r), (err) =>
          log.warn({ repo, pr: number, err: err.message }, 'inline comments rejected, posting summary only'),
        );

    const issues = kept.map((f) => ({
      type: f.category,
      severity: f.severity,
      line: f.line,
      path: f.path,
      description: `${f.path}:${f.line} ${f.title}. ${f.explanation}`,
      recommendation: f.suggestion ?? '',
    }));
    // Shown under the lock file; there is no line to point at.
    const allIssues = [...issues, ...packages.listed.map((p) => ({ type: 'security' as const, severity: p.severity, line: null, path: p.path, description: `${p.title}. ${p.explanation}`, recommendation: '' }))];
    await deps.updateReview(row.id, {
      status: 'done',
      finishedAt: new Date(),
      originalCode: diffText,
      explanation: summary,
      notes,
      detectedIssues: allIssues,
      ...(ai && { provider: ai.provider, model: ai.model, inputTokens: ai.inputTokens, outputTokens: ai.outputTokens, durationMs: ai.durationMs }),
      comparedToSha: since?.sha ?? null,
      githubUrl,
      ...(preview ? { publishState: 'preview', githubDraft: draft } : {}),
    });

    await finishCheck(checkRun);
    await tell((preview ? reviewPreviewNotification : reviewDoneNotification)(row.id, label, allIssues));
    log.info(
      { repo, pr: number, provider: ai?.provider, model: ai?.model, ms: ai?.durationMs, found: ai?.object.findings.length, scanned: found.length + packages.listed.length, related: related.length, preview, kept: kept.length, rejected: gate.rejected.length },
      'pull request reviewed',
    );
    return 'done';
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const permanent = isPermanent(err);
    const last = permanent || attempt.number >= attempt.max;
    if (last && err instanceof HeadMovedError) {
      // The newer commit has its own job.
      log.info({ repo, pr: number, headSha }, 'a newer commit replaced this one, skipping');
      const replaced = 'A newer commit was pushed before this one was reviewed.';
      await deps.updateReview(row.id, { status: 'failed', finishedAt: new Date(), error: replaced });
      await finishCheck({ conclusion: 'neutral', title: 'Replaced by a newer commit', summary: replaced });
      return 'skipped';
    }
    log.error({ repo, pr: number, attempt: attempt.number, permanent, err: message }, last ? 'pull request review failed' : 'pull request review attempt failed, will retry');
    if (last) {
      const userMessage = permanent ? 'The review service isn’t configured right now.' : 'The AI providers or GitHub were unavailable. Push a new commit to try again.';
      await deps.updateReview(row.id, { status: 'failed', finishedAt: new Date(), error: userMessage });
      await finishCheck({ conclusion: 'neutral', title: 'Review could not finish', summary: userMessage });
      await tell(reviewFailedNotification(row.id, label, userMessage));
      throw permanent ? new PermanentReviewError(message) : err;
    }
    await deps.updateReview(row.id, { status: 'queued' });
    // Let the retry create a fresh check instead of leaving this one spinning.
    await finishCheck({ conclusion: 'neutral', title: 'Retrying…', summary: 'The review hit a temporary problem and will retry automatically.' });
    throw err;
  }
}
