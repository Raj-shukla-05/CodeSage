'use client';

import { useState } from 'react';
import { CheckCircle2, ExternalLink, EyeOff, FileCode2, GitPullRequest, Send } from 'lucide-react';
import { ApiError } from '@/api/reviewApi';
import { useReview } from '@/context/ReviewContext';
import type { Review, ToastType } from '@/types';
import { issueText, issuesByFile, parseSavedDiff, severityCounts, textParts } from '@/lib/prReview';
import { usageLabel } from '@/lib/aiCost';
import { formatDuration, issueLabel, timeAgo } from '@/lib/statsMath';

/** Shows `code` and links in review text. Plain React nodes, so nothing in the text can inject HTML. */
const inlineCode = (text: string) =>
  textParts(text).map((p, n) => {
    if (p.kind === 'code') return <code key={n} className="ap-pr__inline">{p.text}</code>;
    if (p.kind === 'link') return <a key={n} className="ap-pr__link" href={p.text} target="_blank" rel="noreferrer">{p.text}</a>;
    return p.text;
  });
const Text = ({ children }: { children: string }) => <p>{inlineCode(children)}</p>;

/** A review of a GitHub pull request: already posted, or a preview waiting to be published. */
export function PullRequestReview({ review, onToast }: { review: Review; onToast: (message: string, type?: ToastType) => void }) {
  const { publishReview } = useReview();
  const [publishing, setPublishing] = useState(false);
  const { repoFullName, prNumber, prTitle, headSha } = review;
  const issues = review.detectedIssues ?? [];
  const diff = parseSavedDiff(review.originalCode);
  const flagged = new Set(issues.map((i) => `${i.path}:${i.line}`));
  const finished = review.status === 'done';
  const unpublished = review.publishState === 'preview' || review.publishState === 'publishing';

  const publish = async () => {
    setPublishing(true);
    try {
      try {
        await publishReview(review.id);
      } catch (err) {
        if (!(err instanceof ApiError && err.code === 'outdated')) throw err;
        if (!window.confirm('This pull request has newer commits than this review, so some comments may be out of date. Publish anyway?')) return;
        await publishReview(review.id, true);
      }
      onToast('Review published on GitHub.', 'success');
    } catch (err) {
      onToast((err instanceof Error && err.message) || 'Couldn’t publish the review.', 'error');
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div className="ap-pr">
      <header className="ap-card ap-pr__head">
        <div className="ap-pr__title">
          <p className="ap-pr__repo"><GitPullRequest size={16} className="ap-gold" /> {repoFullName} #{prNumber}</p>
          <h1>{prTitle || `Pull request #${prNumber}`}</h1>
          <p className="ap-muted">
            {headSha && <>Commit <code>{headSha.slice(0, 7)}</code>{review.comparedToSha && <>, changes since <code>{review.comparedToSha.slice(0, 7)}</code></>} · </>}
            {timeAgo(review.createdAt)}
            {review.model && <> · {review.model}</>}
            {review.durationMs > 0 && <> · {formatDuration(review.durationMs)}</>}
            {review.usage && <> · {usageLabel(review.usage)}</>}
          </p>
        </div>
        <div className="ap-pr__actions">
          <a className={`ap-btn ap-btn--${unpublished ? 'ghost' : 'primary'} ap-btn--md`} href={review.githubUrl ?? `https://github.com/${repoFullName}/pull/${prNumber}`} target="_blank" rel="noreferrer">
            {unpublished ? 'View pull request' : 'Open on GitHub'} <ExternalLink size={15} />
          </a>
          {unpublished && review.canPublish && (
            <button type="button" className="ap-btn ap-btn--primary ap-btn--md" disabled={publishing} onClick={publish}>
              <Send size={15} /> {publishing ? 'Publishing…' : 'Publish to GitHub'}
            </button>
          )}
        </div>
      </header>

      {unpublished && (
        <p className="ap-elsewhere">
          <EyeOff size={16} className="ap-gold" />
          <span><strong>Not posted yet.</strong> Only this workspace can see this review. {review.canPublish ? 'Publishing adds the summary and comments to the pull request.' : 'An owner or admin can publish it.'}</span>
        </p>
      )}

      <section className="ap-card ap-pr__section">
        <h2>Summary</h2>
        {finished ? (
          <>
            <Text>{review.explanation}</Text>
            <div className="ap-pr__counts">
              <strong>{issueLabel(issues.length)}</strong>
              {severityCounts(issues).map((c) => <span key={c.severity} className={`badge badge-${c.severity}`}>{c.count} {c.severity}</span>)}
            </div>
            {review.notes?.length > 0 && (
              <ul className="ap-pr__notes ap-muted">{review.notes.map((note) => <li key={note}>{inlineCode(note)}</li>)}</ul>
            )}
          </>
        ) : (
          <p>{review.status === 'failed' ? review.error || 'This review failed.' : 'This review is still running. Refresh in a moment.'}</p>
        )}
      </section>

      {finished && issues.length === 0 && (
        <p className="ap-card ap-pr__section ap-pr__clean"><CheckCircle2 size={18} /> Nothing to flag in the changed lines.</p>
      )}

      {issuesByFile(issues).map((file) => (
        <section className="ap-card" key={file.path}>
          <h2 className="ap-pr__file"><FileCode2 size={16} className="ap-gold" /> {file.path}</h2>
          {file.issues.map((i, n) => (
            <article className="ap-pr__issue" key={n}>
              <p className="ap-pr__meta">
                <span className={`badge badge-${i.severity}`}>{i.severity}</span>
                {i.line != null && <span>Line {i.line}</span>}
                <span className="ap-pr__type">{i.type}</span>
              </p>
              <Text>{issueText(i)}</Text>
              {i.recommendation && (
                <>
                  <p className="ap-pr__fix">Suggested fix</p>
                  <pre className="ap-pr__code">{i.recommendation}</pre>
                </>
              )}
            </article>
          ))}
        </section>
      ))}

      {diff.length > 0 && (
        <section className="ap-card">
          <h2 className="ap-pr__file">Reviewed changes</h2>
          {diff.map((file) => (
            <div key={file.path}>
              <p className="ap-pr__path">{file.path}</p>
              <div className="ap-diff">
                <table>
                  <tbody>
                    {file.rows.map((r, n) => (
                      <tr key={n} className={`ap-diff--${r.kind}${r.line !== null && flagged.has(`${file.path}:${r.line}`) ? ' is-flagged' : ''}`}>
                        <td className="ap-diff__n">{r.line}</td>
                        <td className="ap-diff__mark">{r.kind === 'add' ? '+' : r.kind === 'del' ? '−' : ''}</td>
                        <td><code>{r.text}</code></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}

export default PullRequestReview;
