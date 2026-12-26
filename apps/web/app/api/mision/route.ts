import { MISSION_POLICY } from "@evolvix/ops";
import { getMission } from "@/lib/mission";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Server-Sent Events of mission control: the board every two seconds (the system telemetry changes on every push, so it is
 * always sent). Read only; behind the session like every other API route.
 */
export async function GET(req: Request) {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const send = (chunk: string) => { if (!closed) controller.enqueue(encoder.encode(chunk)); };
      const close = () => { if (closed) return; closed = true; try { controller.close(); } catch { /* already closed */ } };
      req.signal.addEventListener("abort", close);
      send("retry: 3000\n\n");
      while (!closed) {
        try {
          send(`event: board\ndata: ${JSON.stringify(await getMission().snapshot())}\n\n`);
        } catch (e) {
          send(`event: error\ndata: ${JSON.stringify({ message: e instanceof Error ? e.message.split("\n")[0] : String(e) })}\n\n`);
        }
        await new Promise((r) => setTimeout(r, MISSION_POLICY.pushMs));
      }
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" },
  });
}
