import { prisma } from '@codesage/db';
import { isFinal, subscribeReviewEvents, type ReviewEvent, type ReviewStatus } from '@codesage/queue';
import { getContext, jsonError } from '@/lib/api';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

const MAX_STREAM_MS = 5 * 60_000; // the browser reconnects if it needs longer
const POLL_MS = 3_000; // safety net if a pub/sub message is missed

/**
 * Server-Sent Events stream of one review's progress:
 *   data: {"status":"running","message":"Analyzing your code…"}
 * Ends after "done" or "failed".
 */
export async function GET(req: Request, { params }: Ctx) {
  const ctx = await getContext();
  if (!ctx) return jsonError(401, 'Please sign in first.');
  const { id } = await params;

  const review = await prisma.review.findUnique({ where: { id }, select: { organizationId: true, status: true, error: true } });
  const member =
    review &&
    (await prisma.member.findUnique({
      where: { organizationId_userId: { organizationId: review.organizationId, userId: ctx.user.id } },
      select: { id: true },
    }));
  if (!review || !member) return jsonError(404, 'Review not found.');

  const encoder = new TextEncoder();
  // Shared by start() and cancel(): the client can disconnect at any moment,
  // after which writing to or closing the stream throws.
  let closed = false;
  let cleanup = async () => {};

  const stream = new ReadableStream({
    async start(controller) {
      let last = '';
      const write = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          closed = true; // client went away
        }
      };
      const send = (e: ReviewEvent) => {
        const line = JSON.stringify(e);
        if (closed || line === last) return;
        last = line;
        write(`data: ${line}\n\n`);
        if (isFinal(e.status)) void finish();
      };
      const finish = async () => {
        const wasOpen = !closed;
        closed = true;
        await cleanup();
        if (!wasOpen) return;
        try {
          controller.close();
        } catch {
          /* already closed by the client */
        }
      };

      // Subscribe first, then send the current state, so nothing falls in between.
      const unsubscribe = await subscribeReviewEvents(id, send).catch(() => async () => {});
      const poll = setInterval(async () => {
        const r = await prisma.review.findUnique({ where: { id }, select: { status: true, error: true } }).catch(() => null);
        if (!r) return void finish();
        if (isFinal(r.status as ReviewStatus)) send({ status: r.status as ReviewStatus, message: r.error ?? undefined });
      }, POLL_MS);
      const ping = setInterval(() => write(': ping\n\n'), 15_000);
      const timeout = setTimeout(() => void finish(), MAX_STREAM_MS);
      let cleaned = false;
      cleanup = async () => {
        if (cleaned) return;
        cleaned = true;
        clearInterval(poll);
        clearInterval(ping);
        clearTimeout(timeout);
        await unsubscribe();
      };
      req.signal.addEventListener('abort', () => void finish());

      send({
        status: review.status as ReviewStatus,
        message:
          review.status === 'queued'
            ? 'Waiting for a reviewer…'
            : review.status === 'running'
              ? 'Analyzing your code…'
              : review.status === 'failed'
                ? (review.error ?? undefined)
                : undefined,
      });
    },
    async cancel() {
      closed = true;
      await cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
