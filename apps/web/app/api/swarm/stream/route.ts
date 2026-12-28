import { getSwarm } from "@/lib/swarm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const POLL_MS = 400;
const HEARTBEAT_MS = 15_000;

/**
 * Server-Sent Events of the swarm. Polls `SwarmEvent` by serial id, so it works the same whether the
 * engine runs in this process or in the BullMQ worker. Cursor: `Last-Event-ID` (browser reconnect) or
 * `?after=`; `?mission=` narrows to one mission (otherwise every mission, from now on).
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const missionId = url.searchParams.get("mission");
  const { repo } = getSwarm();
  const header = Number(req.headers.get("last-event-id") ?? NaN);
  const query = Number(url.searchParams.get("after") ?? NaN);
  let cursor = Number.isFinite(header) ? header : Number.isFinite(query) ? query : missionId ? 0 : await repo.lastEventId();

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      let lastBeat = Date.now();
      const send = (chunk: string) => { if (!closed) controller.enqueue(encoder.encode(chunk)); };
      const close = () => { if (closed) return; closed = true; try { controller.close(); } catch { /* already closed */ } };
      req.signal.addEventListener("abort", close);
      send(`retry: 2000\n: conectado (cursor ${cursor})\n\n`);
      while (!closed) {
        try {
          const events = await repo.eventsAfter(cursor, missionId);
          for (const e of events) {
            cursor = e.id;
            send(`id: ${e.id}\nevent: swarm\ndata: ${JSON.stringify(e)}\n\n`);
          }
          if (!events.length && Date.now() - lastBeat > HEARTBEAT_MS) { send(": latido\n\n"); lastBeat = Date.now(); }
          else if (events.length) lastBeat = Date.now();
        } catch (e) {
          send(`event: error\ndata: ${JSON.stringify({ message: e instanceof Error ? e.message : String(e) })}\n\n`);
        }
        await new Promise((r) => setTimeout(r, POLL_MS));
      }
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" },
  });
}
