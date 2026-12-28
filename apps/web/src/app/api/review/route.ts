import { NextResponse } from 'next/server';
import { prisma, type Prisma } from '@codesage/db';
import { reviewRequestSchema, sanitizeCode } from '@codesage/ai';
import { enqueueReview } from '@codesage/queue';
import { getContext, jsonError } from '@/lib/api';
import { reviewLimit, tooManyRequests } from '@/lib/rateLimit';
import { log } from '@/lib/logger';
import { preparePastedCode } from '@/lib/pastedCode';

/**
 * Starts a review: saves it as "queued", hands it to the worker through the
 * queue, and answers immediately (202). Progress comes from
 * GET /api/reviews/:id/events; the result from GET /api/reviews/:id.
 */
export async function POST(req: Request) {
  const ctx = await getContext();
  if (!ctx) return jsonError(401, 'Please sign in first.');
  const { user, organizationId } = ctx;
  // Reviews cost money per call, so only verified accounts can run them.
  if (!user.emailVerified) {
    return jsonError(403, 'Verify your email to start running reviews. Check your inbox or resend the link.');
  }

  const limited = await reviewLimit(user);
  if (!limited.ok) return tooManyRequests(limited, 'reviews');

  const body = await req.json().catch(() => null);
  const parsed = reviewRequestSchema.safeParse({ ...body, code: sanitizeCode(body?.code) });
  if (!parsed.success) return jsonError(400, parsed.error.issues[0]?.message ?? 'Invalid request.');
  const { language } = parsed.data;
  // Before anything is saved: from here on nobody sees a password or key, not the database, the worker or the AI.
  let pasted: ReturnType<typeof preparePastedCode>;
  try {
    pasted = preparePastedCode(parsed.data.code);
  } catch (err) {
    log.error({ err: err instanceof Error ? err.name : 'unknown' }, 'could not hide secrets, review not started');
    return jsonError(500, 'We couldn’t check this code for passwords, so it was not saved or reviewed. Please try again.');
  }

  const review = await prisma.review.create({
    data: { userId: user.id, organizationId, language, originalCode: pasted.originalCode, detectedIssues: pasted.detectedIssues as unknown as Prisma.InputJsonValue, notes: pasted.notes, status: 'queued' },
    select: { id: true, status: true },
  });

  try {
    await enqueueReview(review.id);
  } catch (err) {
    log.error({ reviewId: review.id, err: err instanceof Error ? err.message : String(err) }, 'could not enqueue review');
    await prisma.review.update({
      where: { id: review.id },
      data: { status: 'failed', error: 'The review service is unavailable right now. Please try again shortly.', finishedAt: new Date() },
    });
    return jsonError(503, 'The review service is unavailable right now. Please try again shortly.');
  }

  log.info({ reviewId: review.id, organizationId, language }, 'review queued');
  return NextResponse.json({ success: true, review: { id: review.id, _id: review.id, status: review.status } }, { status: 202 });
}
