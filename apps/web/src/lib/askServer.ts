import { prisma, type RepoQuestion } from '@codesage/db';
import type { AnswerSource, IndexInfo, RepoQuestionItem } from './askCode';

/** Public repositories of a workspace, with the state of their search index. */
export async function askRepositories(organizationId: string) {
  const rows = await prisma.githubRepository.findMany({
    where: { private: false, installation: { organizationId, suspendedAt: null } },
    orderBy: { fullName: 'asc' },
    include: { codeIndex: true },
  });
  const ids = rows.filter((r) => r.codeIndex).map((r) => r.id);
  const counts = ids.length
    ? await prisma.$queryRaw<{ repositoryId: number; pieces: number; embedded: number }[]>`
        SELECT "repositoryId", count(*)::int AS pieces, count("embedding")::int AS embedded FROM "code_chunk" WHERE "repositoryId" = ANY(${ids}) GROUP BY "repositoryId"`
    : [];
  return rows.map(({ id, fullName, htmlUrl, codeIndex: x }) => {
    const n = counts.find((c) => c.repositoryId === id);
    const index: IndexInfo | null = x && {
      status: x.status as IndexInfo['status'],
      commit: x.commit,
      note: x.note,
      builtAt: x.builtAt?.toISOString() ?? null,
      pieces: n?.pieces ?? 0,
      embedded: n?.embedded ?? 0,
    };
    return { id, fullName, htmlUrl, index };
  });
}

/** A repository people of this workspace may ask about; null for private ones, suspended ones and those of others. */
export function findAskable(id: number, organizationId: string) {
  // Ids are 32-bit in the database; larger ones would be an error there.
  if (!Number.isInteger(id) || id < 1 || id > 2_147_483_647) return Promise.resolve(null);
  return prisma.githubRepository.findFirst({ where: { id, private: false, installation: { organizationId, suspendedAt: null } }, include: { codeIndex: true } });
}

export const toItem = (q: RepoQuestion): RepoQuestionItem => ({
  id: q.id,
  question: q.question,
  status: q.status as RepoQuestionItem['status'],
  step: q.step,
  answer: q.answer,
  sources: (q.sources as AnswerSource[] | null) ?? [],
  commit: q.commit,
  error: q.error,
  createdAt: q.createdAt.toISOString(),
});
