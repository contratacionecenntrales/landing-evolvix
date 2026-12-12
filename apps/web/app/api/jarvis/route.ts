import { randomUUID } from "node:crypto";
import { LlmNotConfiguredError } from "@evolvix/agents";
import { EmbedderNotConfiguredError } from "@evolvix/jarvis";
import { z } from "zod";
import { activePolicy } from "@/lib/learning";
import { CONVERSATION_ID, conversationHistory, getJarvis } from "@/lib/jarvis";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const body = z.object({
  message: z.string().trim().min(1, "Escribe una orden.").max(4000),
  conversationId: z.string().regex(CONVERSATION_ID).nullish(),
  focusEvaluationId: z.string().min(1).max(64).nullish(),
});

/**
 * One Jarvis turn, streamed as NDJSON: a `conversation` line, then every JarvisEvent
 * (text deltas, tool calls, agent progress, proposals) and finally `turn.finished`.
 * The turn keeps running and is persisted even if the client disconnects.
 */
export async function POST(req: Request) {
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "Petición inválida." }, { status: 400 });
  const { message, focusEvaluationId } = parsed.data;
  const conversationId = parsed.data.conversationId ?? `conv_${randomUUID()}`;

  const policy = await activePolicy();
  let jarvis;
  try {
    jarvis = getJarvis(policy);
  } catch (e) {
    if (e instanceof LlmNotConfiguredError || e instanceof EmbedderNotConfiguredError) return Response.json({ error: e.message }, { status: 503 });
    throw e;
  }
  const history = await conversationHistory(conversationId);
  const events = jarvis.chat({ message, conversationId, focusEvaluationId: focusEvaluationId ?? null, history });
  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (obj: unknown) => {
        try { controller.enqueue(enc.encode(`${JSON.stringify(obj)}\n`)); } catch { /* client gone: keep running */ }
      };
      send({ type: "conversation", conversationId });
      try {
        for await (const e of events) send(e);
      } catch (e) {
        send({ type: "error", error: (e as Error).message });
      }
      try { controller.close(); } catch { /* already closed */ }
    },
  });
  return new Response(stream, {
    headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" },
  });
}
