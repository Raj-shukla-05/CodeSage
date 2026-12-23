'use client';

import { CheckCircle2, ExternalLink, FileCode2, GitPullRequest } from 'lucide-react';
import type { Review } from '@/types';
import { issueText, issuesByFile, parseSavedDiff, severityCounts } from '@/lib/prReview';
import { formatDuration, issueLabel, timeAgo } from '@/lib/statsMath';

/** Shows `code` in AI text as code. Plain React nodes, so nothing in the text can inject HTML. */
const Text = ({ children }: { children: string }) => (
  <p>{children.split(/`([^`]+)`/).map((part, n) => (n % 2 ? <code key={n} className="ap-pr__inline">{part}</code> : part))}</p>
);

/** A review CodeSage posted on a GitHub pull request. */
export function PullRequestReview({ review }: { review: Review }) {
  const { repoFullName, prNumber, prTitle, headSha } = review;
  const issues = review.detectedIssues ?? [];
  const diff = parseSavedDiff(review.originalCode);
  const flagged = new Set(issues.map((i) => `${i.path}:${i.line}`));
  const finished = review.status === 'done';

  return (
    <div className="ap-pr">
      <header className="ap-card ap-pr__head">
        <div className="ap-pr__title">
          <p className="ap-pr__repo"><GitPullRequest size={16} className="ap-gold" /> {repoFullName} #{prNumber}</p>
          <h1>{prTitle || `Pull request #${prNumber}`}</h1>
          <p className="ap-muted">
            {headSha && <>Commit <code>{headSha.slice(0, 7)}</code> · </>}
            {timeAgo(review.createdAt)}
            {review.model && <> · {review.model}</>}
            {review.durationMs > 0 && <> · {formatDuration(review.durationMs)}</>}
          </p>
        </div>
        <a className="ap-btn ap-btn--primary ap-btn--md" href={review.githubUrl ?? `https://github.com/${repoFullName}/pull/${prNumber}`} target="_blank" rel="noreferrer">
          Open on GitHub <ExternalLink size={15} />
        </a>
      </header>

      <section className="ap-card ap-pr__section">
        <h2>Summary</h2>
        {finished ? (
          <>
            <Text>{review.explanation}</Text>
            <div className="ap-pr__counts">
              <strong>{issueLabel(issues.length)}</strong>
              {severityCounts(issues).map((c) => <span key={c.severity} className={`badge badge-${c.severity}`}>{c.count} {c.severity}</span>)}
            </div>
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
