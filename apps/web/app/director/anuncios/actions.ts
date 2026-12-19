"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { guard } from "@/lib/guard";
import { getAdBrain } from "@/lib/adbrain";

export interface AdBrainState { error: string | null; info?: string | null }

const MAX_BYTES = 10 * 1024 * 1024;

/** Round 1 for the Director's product: 50 hooks × 3 bodies × 3 calls. */
export async function startAdRoundAction(): Promise<void> {
  const user = await guard("startAdRoundAction", "OPERATOR", []);
  const r = await getAdBrain().start(user.name);
  revalidatePath("/director/anuncios");
  redirect(`/director/anuncios?ronda=${r.id}`);
}

/** The ad platform's export (Meta Ads Manager or TikTok Ads Manager, CSV): read by ad code and analysed. */
export async function uploadAdResultsAction(roundId: string, _prev: AdBrainState, form: FormData): Promise<AdBrainState> {
  const file = form.get("file");
  const name = file instanceof File ? file.name : "";
  await guard("uploadAdResultsAction", "OPERATOR", [roundId, name]);
  if (!(file instanceof File) || file.size === 0) return { error: "Elige el CSV exportado del administrador de anuncios." };
  if (file.size > MAX_BYTES) return { error: "El archivo supera 10 MB: exporta solo el nivel de anuncio de esta ronda." };
  try {
    const r = await getAdBrain().upload(roundId, await file.text(), name);
    revalidatePath("/director/anuncios");
    const errs = r.results?.errors.length ?? 0;
    return { error: null, info: `${r.analysis?.matched ?? 0} anuncios leídos${errs ? ` · ${errs} filas sin leer (ver abajo)` : ""}.` };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

/** SANDBOX: the demonstration results, to see the method end to end. */
export async function demoAdResultsAction(roundId: string): Promise<void> {
  await guard("demoAdResultsAction", "OPERATOR", [roundId]);
  await getAdBrain().loadDemo(roundId);
  revalidatePath("/director/anuncios");
}

/** The next round: the control against the winning hooks with another background and new hooks. */
export async function nextAdRoundAction(roundId: string): Promise<void> {
  const user = await guard("nextAdRoundAction", "OPERATOR", [roundId]);
  const r = await getAdBrain().next(roundId, user.name);
  revalidatePath("/director/anuncios");
  redirect(`/director/anuncios?ronda=${r.id}`);
}
