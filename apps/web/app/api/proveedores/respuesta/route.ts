import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getOutreach } from "@/lib/outreach";

export const dynamic = "force-dynamic";

/**
 * Inbound supplier replies (no person in between): the CEO's mailbox automation posts `{ threadId, text }` with
 * `Authorization: Bearer <EVOLVIX_OUTREACH_INBOUND_TOKEN>`. The only write route without a session; it records a reply, nothing else.
 */
export async function POST(req: Request) {
  const token = process.env.EVOLVIX_OUTREACH_INBOUND_TOKEN ?? "";
  if (token.length < 24) return NextResponse.json({ error: "Entrada de respuestas sin configurar (EVOLVIX_OUTREACH_INBOUND_TOKEN, ≥ 24 caracteres)." }, { status: 503 });
  const given = Buffer.from((req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, ""));
  const want = Buffer.from(token);
  if (given.length !== want.length || !timingSafeEqual(given, want)) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { threadId?: unknown; text?: unknown } | null;
  if (!body || typeof body.threadId !== "string" || typeof body.text !== "string") return NextResponse.json({ error: "Se espera { threadId, text }." }, { status: 400 });
  try {
    const r = await getOutreach().recordReply(body.threadId, body.text, "Webhook de entrada");
    return NextResponse.json({ status: r.status, quote: r.quote });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}
