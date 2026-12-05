import { subscribeNotifications } from '@codesage/queue';
import { getUser, jsonError } from '@/lib/api';

export const dynamic = 'force-dynamic';

const MAX_STREAM_MS = 10 * 60_000; // the browser's EventSource reconnects on its own

/**
 * Server-Sent Events: one `data: <notification JSON>` line per new
 * notification for the signed-in user, while the page is open.
 */
export async function GET(req: Request) {
  const user = await getUser();
  if (!user) return jsonError(401, 'Please sign in first.');

  const encoder = new TextEncoder();
  let closed = false;
  let cleanup = async () => {};

  const stream = new ReadableStream({
    async start(controller) {
      const write = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          closed = true;
        }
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

      const unsubscribe = await subscribeNotifications(user.id, (raw) => write(`data: ${raw}\n\n`)).catch(() => async () => {});
      const ping = setInterval(() => write(': ping\n\n'), 15_000);
      const timeout = setTimeout(() => void finish(), MAX_STREAM_MS);
      let cleaned = false;
      cleanup = async () => {
        if (cleaned) return;
        cleaned = true;
        clearInterval(ping);
        clearTimeout(timeout);
        await unsubscribe();
      };
      req.signal.addEventListener('abort', () => void finish());
      write(': connected\n\n');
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
