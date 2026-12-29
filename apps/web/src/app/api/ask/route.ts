import { NextResponse } from 'next/server';
import { prisma } from '@codesage/db';
import { hideSecrets } from '@codesage/github';
import { enqueueRepoQuestion } from '@codesage/queue';
import { getContext, jsonError } from '@/lib/api';
import { askSchema } from '@/lib/askCode';
import { findAskable, toItem } from '@/lib/askServer';
import { githubApp } from '@/lib/github';
import { log } from '@/lib/logger';
import { limit, tooManyRequests } from '@/lib/rateLimit';
import { ASK_REPO_LIMIT, ASK_USER_LIMIT } from '@/lib/rateLimitCore';

export const dynamic = 'force-dynamic';

const UNAVAILABLE = 'Questions can’t be answered right now. Please try again shortly.';

/** The user's own latest questions about one repository, newest first. */
export async function GET(req: Request) {
  const ctx = await getContext();
  if (!ctx) return jsonError(401, 'Please sign in first.');
  const repo = await findAskable(Number(new URL(req.url).searchParams.get('repositoryId')), ctx.organizationId);
  if (!repo) return jsonError(404, 'Repository not found.');
  const rows = await prisma.repoQuestion.findMany({
    where: { userId: ctx.user.id, organizationId: ctx.organizationId, repositoryId: repo.id },
    orderBy: { createdAt: 'desc' },
    take: 20,
  });
  return NextResponse.json({ success: true, items: rows.map(toItem) });
}

/** Saves a question and hands it to the worker (202). The page then asks GET /api/ask/:id for progress. */
export async function POST(req: Request) {
  const ctx = await getContext();
  if (!ctx) return jsonError(401, 'Please sign in first.');
  const { user, organizationId } = ctx;
  // Answers cost money per question, so only verified accounts can ask.
  if (!user.emailVerified) return jsonError(403, 'Verify your email to ask questions. Check your inbox or resend the link.');
  if (!githubApp()) return jsonError(503, UNAVAILABLE);

  const body = askSchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return jsonError(400, body.error.issues[0]?.message ?? 'Invalid request.');
  const repo = await findAskable(body.data.repositoryId, organizationId);
  if (!repo) return jsonError(404, 'Repository not found.');
  if (!repo.codeIndex?.commit) return jsonError(409, 'This repository has no search index yet. Build it first.');

  const perUser = await limit(`ask:user:${user.id}`, ASK_USER_LIMIT);
  if (!perUser.ok) return tooManyRequests(perUser, 'questions');
  const perRepo = await limit(`ask:repo:${repo.id}`, ASK_REPO_LIMIT);
  if (!perRepo.ok) return tooManyRequests(perRepo, 'questions about this repository');

  // Hidden before anything is saved: people paste keys into questions too.
  const row = await prisma.repoQuestion.create({ data: { userId: user.id, organizationId, repositoryId: repo.id, question: hideSecrets(body.data.question) } });
  try {
    await enqueueRepoQuestion({ questionId: row.id });
  } catch (err) {
    log.error({ questionId: row.id, err: err instanceof Error ? err.message : String(err) }, 'could not enqueue question');
    await prisma.repoQuestion.updateMany({ where: { id: row.id }, data: { status: 'failed', error: UNAVAILABLE, finishedAt: new Date() } });
    return jsonError(503, UNAVAILABLE);
  }
  log.info({ questionId: row.id, organizationId, repositoryId: repo.id }, 'repository question queued');
  return NextResponse.json({ success: true, item: toItem(row) }, { status: 202 });
}
