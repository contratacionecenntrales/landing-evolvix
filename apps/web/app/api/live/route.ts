import { LIVE_POLICY } from "@evolvix/ops";
import { getLive } from "@/lib/live";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Server-Sent Events of the live command board: a fresh snapshot of the company's tables every few seconds (only
 * when something changed, plus a heartbeat). Read only; behind the session like every other API route.
 */
export async function GET(req: Request) {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      let last = "";
      let beats = 0;
      const send = (chunk: string) => { if (!closed) controller.enqueue(encoder.encode(chunk)); };
      const close = () => { if (closed) return; closed = true; try { controller.close(); } catch { /* already closed */ } };
      req.signal.addEventListener("abort", close);
      send("retry: 3000\n\n");
      while (!closed) {
        try {
          const board = await getLive().snapshot();
          // the instant changes every time: compare the content without it
          const key = JSON.stringify({ ...board, now: undefined });
          if (key !== last || ++beats >= 4) {
            last = key; beats = 0;
            send(`event: board\ndata: ${JSON.stringify(board)}\n\n`);
          }
        } catch (e) {
          send(`event: error\ndata: ${JSON.stringify({ message: e instanceof Error ? e.message.split("\n")[0] : String(e) })}\n\n`);
        }
        await new Promise((r) => setTimeout(r, LIVE_POLICY.pushMs));
      }
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" },
  });
}
