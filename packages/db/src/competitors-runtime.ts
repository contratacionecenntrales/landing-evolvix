/**
 * Mejora 5 · Competitor watch over the database.
 *
 * The history is the niche's Xray uploads (superseded ones included: each is a dated snapshot of the first page). The last two give
 * event alerts (new entrant, price drop, review surge, BSR jump) for every active product of the niche, stored as ops alerts in their
 * own run (COMPETITOR_WATCH) and pushed by the webhook like the rest (LIVE). It runs after an Xray upload and from the CLI.
 * It never moves a product or creates an evaluation.
 */
import {
  COMPETITOR_POLICY, competitorAlerts, competitorSeries, createNotifier, OPS_POLICY, reconcileAlerts, SEVERITY_RANK,
  type CompetitorPolicy, type CompetitorRow, type CompetitorSnapshot, type Notifier,
} from "@evolvix/ops";
import type { MarketplaceId } from "@evolvix/gatekeeper";
import type { PrismaClient } from "@prisma/client";
import { getPrisma } from "./client.js";
import { EvaluationsRepo } from "./evaluations.js";
import { OpsRepo } from "./ops.js";

type Env = Record<string, string | undefined>;
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown) => (typeof v === "string" && v ? v : null);

export function createCompetitorWatchRuntime(opts: { db?: PrismaClient; env?: Env; clock?: () => Date; notifier?: Notifier; policy?: CompetitorPolicy } = {}) {
  const db = opts.db ?? getPrisma();
  const clock = opts.clock ?? (() => new Date());
  const policy = opts.policy ?? COMPETITOR_POLICY;
  const notifier = opts.notifier ?? createNotifier(opts.env ?? process.env);
  const store = new OpsRepo(db, new EvaluationsRepo(db));

  /** Every successful Xray upload of the niche, oldest first. */
  async function snapshots(projectId: string): Promise<CompetitorSnapshot[]> {
    const imports = await db.dataImport.findMany({
      where: { projectId, source: "HELIUM10_XRAY", status: "SUCCEEDED" },
      orderBy: [{ startedAt: "asc" }, { id: "asc" }],
      include: { rows: { where: { valid: true }, orderBy: { line: "asc" }, select: { data: true } } },
    });
    return imports.map((imp) => ({
      importId: imp.id, at: (imp.finishedAt ?? imp.startedAt).toISOString(),
      rows: imp.rows.map((r): CompetitorRow => {
        const d = (r.data ?? {}) as Record<string, unknown>;
        return {
          asin: String(d.asin ?? ""), title: str(d.title), brand: str(d.brand), price: num(d.price), bsr: num(d.bsr),
          reviews: num(d.reviews), monthlySales: num(d.monthlySales), monthlyRevenue: num(d.monthlyRevenue), sponsored: d.sponsored === true,
        };
      }).filter((r) => r.asin),
    }));
  }

  async function series(projectId: string) {
    const snaps = await snapshots(projectId);
    return { snapshots: snaps.map((s) => ({ importId: s.importId, at: s.at, rows: s.rows.length })), series: competitorSeries(snaps, policy), policyVersion: policy.version };
  }

  /** Compare the last two Xray snapshots of the niche → alerts for its active products. */
  async function run(projectId: string, trigger: string) {
    const project = await db.researchProject.findUniqueOrThrow({ where: { id: projectId }, select: { id: true, name: true, marketplace: true, products: { where: { stage: { notIn: ["REJECTED", "ARCHIVED"] } }, select: { id: true } } } });
    const snaps = await snapshots(projectId);
    const productIds = project.products.map((p) => p.id);
    const curr = snaps.at(-1) ?? null;
    const prev = snaps.at(-2) ?? null;
    const started = clock();
    const opsRun = await store.startRun("COMPETITOR_WATCH", trigger, started);
    const detected = curr ? competitorAlerts(prev, curr, { nicheName: project.name, marketplace: (project.marketplace ?? null) as MarketplaceId | null, productIds }, policy) : [];
    // event alerts only: nothing to resolve (reconcile just dedupes)
    const { upsert } = reconcileAlerts([], detected, { productIds, listingIds: [] });
    let created = 0;
    const fresh = [];
    for (const a of upsert) { const r = await store.upsertAlert(a, clock(), opsRun.id); if (r.created) { created++; fresh.push(a); } }
    const notifiable = fresh.filter((a) => OPS_POLICY.alerts.notify.includes(a.severity)).sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]);
    const sent = notifiable.length ? await notifier.notify(notifiable.map((a) => ({ severity: a.severity, title: a.title, body: a.body, path: "/alertas" }))) : null;
    const summary = {
      projectId, niche: project.name, snapshots: snaps.length, previousImportId: prev?.importId ?? null, currentImportId: curr?.importId ?? null,
      products: productIds.length, alerts: upsert.length, alertsCreated: created, notified: sent?.detail ?? "",
      byKind: Object.fromEntries([...new Set(upsert.map((a) => a.kind))].map((k) => [k, upsert.filter((a) => a.kind === k).length / Math.max(1, productIds.length)])),
      note: !curr ? "El nicho no tiene ningún Xray." : !prev ? "Primer Xray del nicho: la vigilancia empieza con el siguiente export." : null,
    };
    await store.finishRun(opsRun.id, "SUCCEEDED", clock(), summary);
    return { runId: opsRun.id, ...summary };
  }

  /** Every niche with at least two Xray uploads (CLI / manual run). */
  async function runAll(trigger: string) {
    const groups = await db.dataImport.groupBy({ by: ["projectId"], where: { source: "HELIUM10_XRAY", status: "SUCCEEDED" }, _count: { _all: true } });
    const out = [];
    const ids = groups.filter((x) => x._count._all >= 2 && x.projectId).map((x) => x.projectId!).sort();
    for (const id of ids) out.push(await run(id, trigger));
    return out;
  }

  return { snapshots, series, run, runAll, policy };
}
export type CompetitorWatchRuntime = ReturnType<typeof createCompetitorWatchRuntime>;
