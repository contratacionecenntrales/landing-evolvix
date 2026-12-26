"use server";

import { revalidatePath } from "next/cache";
import { guard } from "@/lib/guard";
import { getOutreach } from "@/lib/outreach";

export interface ReplyFormState { error: string | null; done: string | null }

/** Run the agent now (the autopilot runs it every cycle). */
export async function runOutreachAction(): Promise<void> {
  await guard("runOutreachAction", "OPERATOR", []);
  await getOutreach().run("web");
  revalidatePath("/proveedores");
}

/** A supplier's reply pasted in the room (the inbound webhook does the same without a person). */
export async function recordReplyAction(threadId: string, _prev: ReplyFormState, form: FormData): Promise<ReplyFormState> {
  const text = String(form.get("reply") ?? "");
  const user = await guard("recordReplyAction", "OPERATOR", [threadId, text]);
  try {
    const r = await getOutreach().recordReply(threadId, text, `Pegada por ${user.name}`);
    revalidatePath("/proveedores");
    const q = r.quote;
    return { error: null, done: r.status === "QUOTED" ? `Cotización leída: ${q.unitPriceUsd} US$/ud${q.moq ? ` · MOQ ${q.moq}` : ""}${q.leadDays ? ` · ${q.leadDays} días` : ""}. Añadida a las cotizaciones del producto.` : "Respuesta guardada: no trae precio con su unidad, el agente sigue la conversación." };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e), done: null };
  }
}
