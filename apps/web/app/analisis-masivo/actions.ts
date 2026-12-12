"use server";

import { guard } from "@/lib/guard";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { parseBulkCandidates } from "@evolvix/connectors";
import { getPortfolio, sandboxBatch } from "@/lib/portfolio";

export type BatchState = { error?: string } | undefined;
const MAX_BYTES = 20 * 1024 * 1024;

async function startFromCsv(text: string, fileName: string, trigger: string) {
  const parsed = parseBulkCandidates(text);
  if (!parsed.candidates.length) {
    const first = parsed.errors.slice(0, 3).map((e) => `fila ${e.row}: ${e.message}`).join(" · ");
    return { error: `El archivo no tiene ningún candidato válido. ${first}` };
  }
  const { runId } = await getPortfolio().start({
    name: fileName.replace(/\.csv$/i, ""), source: "CSV", fileName, trigger, candidates: parsed.candidates, parseErrors: parsed.errors,
  });
  return { runId };
}

export async function uploadBatchAction(_: BatchState, fd: FormData): Promise<BatchState> {
  await guard("uploadBatchAction", "OPERATOR", [_, fd]);
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Selecciona un archivo CSV (descarga la plantilla si no la tienes)." };
  if (file.size > MAX_BYTES) return { error: "El archivo supera 20 MB: divídelo en varios análisis." };
  if (/\.xlsx?$/i.test(file.name)) return { error: "XLSX no está soportado: exporta la hoja como CSV." };
  let r;
  try {
    r = await startFromCsv(await file.text(), file.name, "web:upload");
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
  if ("error" in r) return { error: r.error };
  revalidatePath("/analisis-masivo");
  redirect(`/analisis-masivo?run=${r.runId}`);
}

export async function sandboxBatchAction(): Promise<void> {
  await guard("sandboxBatchAction", "OPERATOR", []);
  const r = await startFromCsv(await sandboxBatch(), "lote-sandbox-60.csv", "web:sandbox");
  if ("error" in r) throw new Error(r.error);
  redirect(`/analisis-masivo?run=${r.runId}`);
}

export async function pipelineBatchAction(): Promise<void> {
  await guard("pipelineBatchAction", "OPERATOR", []);
  const { runId } = await getPortfolio().fromPipeline("web:pipeline");
  redirect(`/analisis-masivo?run=${runId}`);
}

export async function newRoundAction(previousRunId: string): Promise<void> {
  await guard("newRoundAction", "OPERATOR", [previousRunId]);
  const { runId } = await getPortfolio().newRound(previousRunId, "web:round");
  redirect(`/analisis-masivo?run=${runId}`);
}

/** Finalist → niche «Lote · …» + product + full Gatekeeper evaluation; the CEO decides from there. */
export async function promoteAction(runId: string, candidateId: string): Promise<void> {
  await guard("promoteAction", "OPERATOR", [runId, candidateId]);
  const r = await getPortfolio().promote(runId, candidateId);
  revalidatePath("/");
  redirect(`/evaluaciones/${r.evaluationId}`);
}
