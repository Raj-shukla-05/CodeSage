import type { Review } from '@codesage/db';

export function toReviewDto(r: Review) {
  return {
    id: r.id,
    _id: r.id, // older UI components read _id
    status: r.status,
    error: r.error,
    language: r.language,
    originalCode: r.originalCode,
    improvedCode: r.improvedCode,
    explanation: r.explanation,
    detectedIssues: r.detectedIssues,
    suggestions: r.suggestions,
    provider: r.provider,
    model: r.model,
    source: r.source,
    repoFullName: r.repoFullName,
    prNumber: r.prNumber,
    prTitle: r.prTitle,
    headSha: r.headSha,
    githubUrl: r.githubUrl,
    durationMs: r.durationMs,
    createdAt: r.createdAt,
  };
}
