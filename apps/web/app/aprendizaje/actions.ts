"use server";

import { guard } from "@/lib/guard";
import { revalidatePath } from "next/cache";
import { LaunchNotRecordedError } from "@evolvix/db";
import { launchOutcomeSchema } from "@evolvix/gatekeeper";
import { fmt } from "@evolvix/jarvis";
import { getMemory } from "@/lib/jarvis";
import { getLearning, sandboxLaunchTexts } from "@/lib/learning";
import { getQueue } from "@/lib/ops";
import { MARKETPLACES, type MarketplaceId } from "@evolvix/gatekeeper";

export type LearnState = { ok?: boolean; message?: string; error?: string; errors?: string[] } | undefined;
const MAX_BYTES = 5 * 1024 * 1024;

const known = (e: unknown) => e instanceof LaunchNotRecordedError || (e instanceof Error && e.name === "ZodError");
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Form numbers: «18,5» or «18.5»; percentages are typed as percentages (18,5 → 0.185). */
function num(fd: FormData, k: string, percent = false): number | undefined {
  const raw = String(fd.get(k) ?? "").trim().replace("%", "").replace(",", ".");
  if (!raw) return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? (percent ? n / 100 : n) : Number.NaN;
}

export async function recordLaunchAction(_: LearnState, fd: FormData): Promise<LearnState> {
  await guard("recordLaunchAction", "OPERATOR", [_, fd]);
  const launched = String(fd.get("launchedAt") ?? "");
  const candidate = {
    marketplace: String(fd.get("marketplace") ?? ""),
    launchedAt: launched ? new Date(`${launched}T00:00:00.000Z`).toISOString() : "",
    observedDays: num(fd, "observedDays"), unitsSold: num(fd, "unitsSold"), avgSellingPrice: num(fd, "avgSellingPrice"),
    netMargin: num(fd, "netMargin", true), tacos: num(fd, "tacos", true),
    roi: num(fd, "roi", true), acos: num(fd, "acos", true), rating: num(fd, "rating"),
    returnRate: num(fd, "returnRate", true), landedCostPerUnit: num(fd, "landedCostPerUnit"),
    discontinued: fd.get("discontinued") === "on" ? true : undefined,
  };
  const parsed = launchOutcomeSchema.safeParse(Object.fromEntries(Object.entries(candidate).filter(([, v]) => v !== undefined)));
  if (!parsed.success) return { error: "Revisa los campos.", errors: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) };
  try {
    const r = await getLearning().record({ product: String(fd.get("product") ?? ""), outcome: parsed.data, source: "MANUAL" });
    revalidatePath("/aprendizaje");
    return { ok: true, message: `Resultado de «${r.name}» guardado. Vuelve a calibrar para que cuente.` };
  } catch (e) {
    if (known(e)) return { error: message(e) };
    throw e;
  }
}

export async function importLaunchesAction(_: LearnState, fd: FormData): Promise<LearnState> {
  await guard("importLaunchesAction", "OPERATOR", [_, fd]);
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Selecciona un archivo CSV (descarga la plantilla si no la tienes)." };
  if (file.size > MAX_BYTES) return { error: "El archivo supera 5 MB." };
  if (/\.xlsx?$/i.test(file.name)) return { error: "XLSX no está soportado: exporta la hoja como CSV." };
  const r = await getLearning().importCsv(await file.text());
  revalidatePath("/aprendizaje");
  return {
    ok: r.saved > 0, message: `${r.saved} resultado(s) guardado(s) · ${r.errors.length} fila(s) con errores.`,
    errors: r.errors.slice(0, 20).map((e) => `fila ${e.row}${e.product ? ` (${e.product})` : ""}: ${e.message}`),
  };
}

export async function loadSandboxLaunchesAction(): Promise<LearnState> {
  await guard("loadSandboxLaunchesAction", "OPERATOR", []);
  if (process.env.EVOLVIX_MODE === "LIVE") return { error: "En LIVE solo cuentan los lanzamientos reales." };
  const t = await sandboxLaunchTexts();
  const r = await getLearning().loadSandbox(t.bulk, t.launches);
  revalidatePath("/aprendizaje");
  return { ok: true, message: `${r.saved} lanzamientos de demostración cargados.` };
}

export async function calibrateAction(): Promise<LearnState> {
  await guard("calibrateAction", "OPERATOR", []);
  const r = await getLearning().calibrate("web:CEO");
  revalidatePath("/aprendizaje");
  return r.result.proposal
    ? { ok: true, message: `Propuesta ${r.result.proposal.version}: ${r.result.proposal.changes.length} cambio(s). Decide abajo.` }
    : { ok: true, message: r.result.proposalReason };
}

export async function decideCalibrationAction(runId: string, decision: "ACCEPT" | "REJECT", _: LearnState, fd: FormData): Promise<LearnState> {
  await guard("decideCalibrationAction", "OWNER", [runId, decision, _, fd]);
  const note = String(fd.get("note") ?? "").trim().slice(0, 500);
  try {
    const r = await getLearning().decide(runId, decision, note);
    const at = new Date();
    await getMemory().remember({
      kind: "DECISION", productId: null, sourceKey: `calibration-decision:${runId}`, createdAt: at,
      content: r.status === "ACCEPTED"
        ? `${fmt.isoDate(at)} · El CEO aceptó la política calibrada ${r.version} a partir de los lanzamientos reales: las evaluaciones nuevas la usan.${note ? ` ${note}` : ""}`
        : `${fmt.isoDate(at)} · El CEO rechazó la propuesta de calibración ${runId}; sigue la política en vigor.${note ? ` ${note}` : ""}`,
      metadata: { calibrationRunId: runId, decision },
    }).catch(() => undefined); // memory is a convenience; the decision is already stored
    revalidatePath("/aprendizaje");
    revalidatePath("/");
    return { ok: true, message: r.status === "ACCEPTED" ? `Política ${r.version} en vigor para las evaluaciones nuevas.` : "Propuesta rechazada." };
  } catch (e) {
    if (known(e)) return { error: message(e) };
    throw e;
  }
}

export async function revertPolicyAction(): Promise<LearnState> {
  await guard("revertPolicyAction", "OWNER", []);
  const r = await getLearning().revert("Vuelta a la política del código (CEO).");
  revalidatePath("/aprendizaje");
  revalidatePath("/");
  return { ok: true, message: `Política del código ${r.version} en vigor.` };
}

// ─── F11 · ventas reales de los lanzamientos ─────────────────────────────────

export async function trackLaunchAction(_: LearnState, fd: FormData): Promise<LearnState> {
  await guard("trackLaunchAction", "OPERATOR", [_, fd]);
  const marketplace = String(fd.get("marketplace") ?? "") as MarketplaceId;
  const launched = String(fd.get("launchedAt") ?? "");
  if (!MARKETPLACES.includes(marketplace)) return { error: "Elige el marketplace." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(launched)) return { error: "Indica la fecha de lanzamiento." };
  try {
    const r = await getLearning().track({
      product: String(fd.get("product") ?? ""), marketplace, launchedAt: new Date(`${launched}T00:00:00.000Z`),
      externalId: String(fd.get("externalId") ?? ""), note: String(fd.get("note") ?? ""),
    });
    revalidatePath("/aprendizaje");
    return { ok: true, message: `«${r.name}» en seguimiento (${r.externalId}). Pulsa «Leer ventas ahora» o espera a la lectura del lunes.` };
  } catch (e) {
    if (known(e)) return { error: message(e) };
    throw e;
  }
}

export async function untrackLaunchAction(trackingId: string): Promise<LearnState> {
  await guard("untrackLaunchAction", "OPERATOR", [trackingId]);
  await getLearning().untrack(trackingId);
  revalidatePath("/aprendizaje");
  return { ok: true, message: "Seguimiento detenido; sus lecturas se conservan." };
}

export async function readSalesAction(): Promise<LearnState> {
  await guard("readSalesAction", "OPERATOR", []);
  const r = await (await getQueue()).enqueue("launch-sales", { trigger: "manual:CEO" });
  revalidatePath("/aprendizaje");
  revalidatePath("/", "layout");
  if (r.mode === "queued") return { ok: true, message: `Lectura encolada (#${r.jobId}): el worker la ejecuta en segundo plano.` };
  const s = r.result;
  const cal = s.calibration?.proposed ? ` · nueva propuesta ${s.calibration.proposed.version}` : "";
  return { ok: s.status !== "FAILED", message: `${s.launches} lanzamiento(s): ${s.ready} listo(s) para confirmar (${s.withAds} con el TACoS de Amazon Ads) · ${s.incomplete} incompleto(s) · ${s.failed} fallido(s)${cal}.` };
}

export async function confirmReadingAction(readingId: string, _: LearnState, fd: FormData): Promise<LearnState> {
  await guard("confirmReadingAction", "OPERATOR", [readingId, _, fd]);
  const tacos = num(fd, "tacos", true);
  if (tacos === undefined || Number.isNaN(tacos)) return { error: "El TACoS es obligatorio (publicidad / ingresos sin IVA, en %)." };
  const extra = {
    tacos, acos: num(fd, "acos", true), rating: num(fd, "rating"), returnRate: num(fd, "returnRate", true),
    landedCostPerUnit: num(fd, "landedCostPerUnit"), discontinued: fd.get("discontinued") === "on" ? true : undefined,
  };
  if (Object.values(extra).some((v) => typeof v === "number" && Number.isNaN(v))) return { error: "Hay un número no válido." };
  try {
    const r = await getLearning().confirmReading(readingId, extra);
    revalidatePath("/aprendizaje");
    revalidatePath("/", "layout");
    return { ok: true, message: `Resultado de «${r.name}» (${r.marketplace}) registrado desde las ventas reales. Cuenta en la próxima calibración.` };
  } catch (e) {
    if (known(e)) return { error: message(e) };
    throw e;
  }
}
