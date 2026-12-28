"use server";

import { guard } from "@/lib/guard";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getOps, getQueue } from "@/lib/ops";

export type OpsState = { ok?: boolean; message?: string; error?: string } | undefined;

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

function refresh() {
  for (const p of ["/operaciones", "/alertas", "/jarvis", "/analisis-masivo", "/"]) revalidatePath(p);
}

/** Sync the marketplaces now: inline without Redis, queued for the worker with REDIS_URL. */
export async function syncNowAction(_: OpsState, fd: FormData): Promise<OpsState> {
  await guard("syncNowAction", "OPERATOR", [_, fd]);
  const productId = fd.get("productId");
  try {
    const q = await getQueue();
    const r = await q.enqueue("marketplace-sync", { trigger: "manual:CEO", ...(typeof productId === "string" && productId ? { productIds: [productId] } : {}) });
    refresh();
    if (r.mode === "queued") return { ok: true, message: `Sincronización encolada (#${r.jobId}). El worker la ejecutará en segundos.` };
    const s = r.result;
    return {
      ok: true,
      message: `Sincronización ${s.status === "SUCCEEDED" ? "correcta" : s.status === "PARTIAL" ? "parcial" : "fallida"}: ${s.listings} listings, ${s.reevaluated.length} re-evaluados, ${s.alertsCreated} alertas nuevas, ${s.alertsResolved} resueltas.`,
    };
  } catch (e) {
    return { error: `No se pudo sincronizar: ${msg(e)}` };
  }
}

export async function briefingNowAction(_: OpsState): Promise<OpsState> {
  await guard("briefingNowAction", "OPERATOR", [_]);
  try {
    const r = await (await getQueue()).enqueue("daily-briefing", { trigger: "manual:CEO" });
    refresh();
    return r.mode === "queued"
      ? { ok: true, message: `Briefing encolado (#${r.jobId}).` }
      : { ok: true, message: `Briefing generado con ${r.result.openAlerts} alertas de mercado abiertas · ${r.result.notified}.` };
  } catch (e) {
    return { error: `No se pudo generar el briefing: ${msg(e)}` };
  }
}

/** F8: the weekly stress watch of the pipeline, now (inline without Redis, queued for the worker with REDIS_URL). */
export async function watchNowAction(_: OpsState): Promise<OpsState> {
  await guard("watchNowAction", "OPERATOR", [_]);
  try {
    const r = await (await getQueue()).enqueue("portfolio-watch", { trigger: "manual:CEO" });
    refresh();
    if (r.mode === "queued") return { ok: true, message: `Vigilancia encolada (#${r.jobId}). El worker la ejecutará en segundos.` };
    const s = r.result;
    if (!s.portfolioRunId) return { ok: true, message: "No hay productos evaluados en el pipeline." };
    return {
      ok: true,
      message: `Vigilancia de ${s.products} productos: finalistas ${s.previousFinalists ?? "—"} → ${s.finalists}, ${s.alertsCreated} alertas nuevas, ${s.alertsResolved} resueltas.`,
    };
  } catch (e) {
    return { error: `No se pudo vigilar la cartera: ${msg(e)}` };
  }
}

const alertSchema = z.object({ id: z.string().min(1), op: z.enum(["ACKNOWLEDGED", "RESOLVED"]) });

/** The CEO marks an alert as seen, or closes it. */
export async function alertAction(_: OpsState, fd: FormData): Promise<OpsState> {
  await guard("alertAction", "OPERATOR", [_, fd]);
  const parsed = alertSchema.safeParse({ id: fd.get("id"), op: fd.get("op") });
  if (!parsed.success) return { error: "Acción no válida." };
  const ok = await getOps().repos.ops.setAlertStatus(parsed.data.id, parsed.data.op, "CEO", new Date());
  refresh();
  return ok ? { ok: true, message: parsed.data.op === "ACKNOWLEDGED" ? "Marcada como vista." : "Alerta resuelta." } : { error: "La alerta ya no está activa." };
}
