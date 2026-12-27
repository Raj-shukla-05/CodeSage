import { prisma, type Review } from '@codesage/db';
import { summarizeCalls, type AiUsage } from './aiCost';
import { canManage, type Role } from './workspace';

/** A review is visible to members of the workspace it belongs to. */
export async function findInWorkspace(id: string, userId: string) {
  const review = await prisma.review.findUnique({ where: { id } });
  if (!review) return null;
  const member = await prisma.member.findUnique({
    where: { organizationId_userId: { organizationId: review.organizationId, userId } },
    select: { role: true },
  });
  return member ? { review, role: member.role as Role } : null;
}

/** What the review's AI calls used and cost. Owners and admins only. */
export async function getReviewUsage(reviewId: string, role: Role): Promise<AiUsage | null> {
  if (!canManage(role)) return null;
  const calls = await prisma.aiCall.findMany({ where: { reviewId }, select: { inputTokens: true, outputTokens: true, costUsd: true } });
  return summarizeCalls(calls.map((c) => ({ ...c, costUsd: c.costUsd === null ? null : Number(c.costUsd) })));
}

export function toReviewDto(r: Review, role: Role, usage: AiUsage | null) {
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
    notes: r.notes,
    provider: r.provider,
    model: r.model,
    source: r.source,
    repoFullName: r.repoFullName,
    prNumber: r.prNumber,
    prTitle: r.prTitle,
    headSha: r.headSha,
    comparedToSha: r.comparedToSha,
    githubUrl: r.githubUrl,
    publishState: r.publishState,
    canPublish: canManage(role),
    durationMs: r.durationMs,
    usage,
    createdAt: r.createdAt,
  };
}
