import "server-only";
import {
  AGENTS, buildSignals, Helium10ParseError, parseHelium10, REPORT_SPECS, type Helium10Report,
} from "@evolvix/connectors";
import { createCompetitorWatchRuntime, createRepos, createSellerIntelRuntime, reportOfSource } from "@evolvix/db";
import { median } from "./stats";

/** Upload slots, in display order. Each report is routed to its owner agent. */
export const SLOTS: Helium10Report[] = ["XRAY", "BLACK_BOX", "CEREBRO", "MAGNET"];

let repos: ReturnType<typeof createRepos> | undefined;
export function getRepos() {
  repos ??= createRepos();
  return repos;
}

export type UploadOutcome =
  | { ok: true; report: Helium10Report; rowsOk: number; rowsRejected: number; warnings: string[]; competitorAlerts?: number }
  | { ok: false; error: string };

export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

/** Parse a manual upload in the slot of its report and store it as the active file. */
export async function uploadReport(projectId: string, report: Helium10Report, file: File): Promise<UploadOutcome> {
  const { imports } = getRepos();
  if (file.size === 0) return { ok: false, error: "El archivo está vacío." };
  if (file.size > MAX_UPLOAD_BYTES) return { ok: false, error: "El archivo supera 20 MB." };
  if (/\.xlsx?$/i.test(file.name)) {
    return { ok: false, error: "Exporta desde Helium 10 en CSV (los XLSX aún no se aceptan)." };
  }
  const content = await file.text();
  try {
    const parsed = parseHelium10(content, { fileName: file.name, expected: report });
    const saved = await imports.saveParsed(projectId, parsed);
    // Mejora 5 · a new Xray is a new snapshot of the first page: compare it with the previous one (competitor alerts)
    let competitorAlerts: number | undefined;
    if (report === "XRAY") {
      try { competitorAlerts = (await createCompetitorWatchRuntime().run(projectId, "upload")).alertsCreated; }
      catch (e) { console.error("competitor watch failed", e); } // the upload is stored either way
      // the Analista de vendedores re-reads every seller with the new photo of page 1
      try { await createSellerIntelRuntime().run("upload"); }
      catch (e) { console.error("seller intel failed", e); }
    }
    return { ok: true, report, rowsOk: saved.rowsOk, rowsRejected: saved.rowsRejected, warnings: parsed.warnings, ...(competitorAlerts !== undefined ? { competitorAlerts } : {}) };
  } catch (e) {
    if (e instanceof Helium10ParseError) {
      await imports.recordFailure(projectId, report, file.name, e.message);
      return { ok: false, error: e.message };
    }
    throw e;
  }
}

/** Everything the niche page needs: project, slot status, rows, derived Gatekeeper signals. */
export async function getNicheView(projectId: string) {
  const { projects, imports } = getRepos();
  const project = await projects.get(projectId);
  if (!project) return null;
  const rows = await imports.activeRows(projectId);
  const build = buildSignals({
    xray: rows.XRAY, cerebro: rows.CEREBRO, magnet: rows.MAGNET, establishedBrands: project.establishedBrands,
  });

  const slots = SLOTS.map((report) => {
    const spec = REPORT_SPECS[report];
    const history = project.imports.filter((i) => reportOfSource(i.source) === report);
    const active = history.find((i) => i.supersededAt === null && i.status === "SUCCEEDED") ?? null;
    const lastFailure = history[0]?.status === "FAILED" ? history[0] : null;
    return {
      report, label: spec.label, description: spec.description,
      owner: AGENTS[spec.owner],
      active: active && {
        fileName: active.fileName, rowsOk: active.rowsOk, rowsRejected: active.rowsRejected,
        finishedAt: active.finishedAt?.toISOString() ?? null, warnings: active.warnings, numberLocale: active.numberLocale,
      },
      lastError: lastFailure ? String((lastFailure.errors as { message?: string } | null)?.message ?? "Error") : null,
      uploads: history.length,
    };
  });

  const xray = rows.XRAY ?? [];
  const prices = xray.map((r) => Number(r.data.price)).filter((x) => x > 0);
  const suggestions = {
    category: typeof xray[0]?.data.category === "string" ? xray[0].data.category : "",
    medianPrice: prices.length ? median(prices) : null,
  };

  return { project, slots, rows, build, suggestions };
}

export type NicheView = NonNullable<Awaited<ReturnType<typeof getNicheView>>>;
