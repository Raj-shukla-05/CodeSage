import { NextResponse } from 'next/server';
import { prisma } from '@codesage/db';
import { reviewCode, ReviewError, reviewRequestSchema, sanitizeCode } from '@codesage/ai';
import { getContext, jsonError, rateLimit } from '@/lib/api';
import { toReviewDto } from '@/lib/reviews';

export const maxDuration = 120;

export async function POST(req: Request) {
  const ctx = await getContext();
  if (!ctx) return jsonError(401, 'Please sign in first.');
  const { user, organizationId } = ctx;
  // Reviews cost money per call, so only verified accounts can run them.
  if (!user.emailVerified) {
    return jsonError(403, 'Verify your email to start running reviews. Check your inbox or resend the link.');
  }

  if (!rateLimit(`review:${user.id}`, 10, 60_000)) {
    return jsonError(429, 'Too many reviews in a short time. Please wait a minute.');
  }

  const body = await req.json().catch(() => null);
  const parsed = reviewRequestSchema.safeParse({ ...body, code: sanitizeCode(body?.code) });
  if (!parsed.success) return jsonError(400, parsed.error.issues[0]?.message ?? 'Invalid request.');
  const { code, language } = parsed.data;

  try {
    const result = await reviewCode(code, language);
    const saved = await prisma.review.create({
      data: {
        userId: user.id,
        organizationId,
        language,
        originalCode: code,
        improvedCode: result.review.improvedCode,
        explanation: result.review.explanation,
        detectedIssues: result.review.detectedIssues,
        suggestions: result.review.suggestions,
        provider: result.provider,
        model: result.model,
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
        durationMs: result.durationMs,
        cached: result.cached,
      },
    });
    return NextResponse.json({ success: true, cached: result.cached, review: toReviewDto(saved) });
  } catch (err) {
    if (err instanceof ReviewError) {
      console.error('Review failed', err.causes);
      return jsonError(502, err.message);
    }
    throw err;
  }
}
