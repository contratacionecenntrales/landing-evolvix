import "server-only";
import { activePolicy } from "./learning";
import { keywordInsightsFromRows } from "@evolvix/agents";
import { buildMarketMatrix } from "@evolvix/ops";
import { createCompetitorWatchRuntime, createDemandRuntime } from "@evolvix/db";
import { getNicheView, getRepos } from "@/lib/niche";
import { getOps } from "@/lib/ops";

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown) => (typeof v === "string" && v ? v : null);

/**
 * Pantalla 5 · Laboratorio Helium 10 & Market Matrix.
 * - Lab: the niche's active Helium 10 exports (one slot per report), the Xray top 10, Black Box and the
 *   Cerebro/Magnet keywords, and what the Gatekeeper still needs that Helium 10 does not export.
 * - Matrix: one product across Amazon US/EU, Walmart and TikTok Shop (study + synced listings + evaluation).
 */
export async function labView(nicheId: string | undefined, productId: string | undefined) {
  const repos = getRepos();
  const projects = await repos.projects.list();
  const niches = projects.map((p) => ({ id: p.id, name: p.name, imports: p.imports.length, products: p.products.length }));
  // Market Matrix products: richest study first (viable marketplaces, then listed), then Gatekeeper score
  const ops = getOps().repos.ops;
  const [pipeline, studied, listings] = await Promise.all([repos.jarvisData.pipeline(), ops.productsWithStudies(), ops.listingsOverview()]);
  const studyOf = new Map(studied.filter((s) => s.study).map((s) => [s.id, s.study!]));
  const products = pipeline.filter((p) => p.stage !== "ARCHIVED" && (p.latest || studyOf.has(p.productId)))
    .map((p) => ({
      productId: p.productId, name: p.name, projectId: p.projectId, study: studyOf.has(p.productId),
      viable: studyOf.get(p.productId)?.viable ?? -1, listed: studyOf.get(p.productId)?.listed ?? -1,
      evaluationId: p.latest?.evaluationId ?? null, score: p.latest?.totalScore ?? 0,
    }))
    .sort((a, b) => b.viable - a.viable || b.listed - a.listed || b.score - a.score || a.name.localeCompare(b.name));
  const selectedProduct = products.find((p) => p.productId === productId) ?? products[0] ?? null;

  // Niche: the one asked for, else the selected product's (if it has exports), else the one with most reports
  const productNiche = niches.find((n) => n.id === selectedProduct?.projectId && n.imports > 0);
  const selectedNiche = niches.find((n) => n.id === nicheId) ?? productNiche ?? [...niches].sort((a, b) => b.imports - a.imports)[0] ?? null;

  let lab = null;
  if (selectedNiche) {
    const view = await getNicheView(selectedNiche.id);
    if (view) {
      const xray = (view.rows.XRAY ?? []).map((r) => r.data);
      const byRevenue = [...xray].sort((a, b) => (num(b.monthlyRevenue) ?? 0) - (num(a.monthlyRevenue) ?? 0));
      const totalRevenue = byRevenue.reduce((s, r) => s + (num(r.monthlyRevenue) ?? 0), 0);
      const top3 = byRevenue.slice(0, 3).reduce((s, r) => s + (num(r.monthlyRevenue) ?? 0), 0);
      const competitors = byRevenue.slice(0, 10).map((r) => ({
        asin: str(r.asin), title: str(r.title), brand: str(r.brand), price: num(r.price), monthlySales: num(r.monthlySales),
        monthlyRevenue: num(r.monthlyRevenue), bsr: num(r.bsr), reviews: num(r.reviews), rating: num(r.rating), seller: str(r.seller), fulfillment: str(r.fulfillment),
      }));
      const blackBox = (view.rows.BLACK_BOX ?? []).map((r) => r.data)
        .sort((a, b) => (num(b.monthlyRevenue) ?? 0) - (num(a.monthlyRevenue) ?? 0)).slice(0, 10)
        .map((r) => ({ asin: str(r.asin), title: str(r.title), brand: str(r.brand), price: num(r.price), monthlySales: num(r.monthlySales), monthlyRevenue: num(r.monthlyRevenue), reviews: num(r.reviews), salesTrend90d: num(r.salesTrend90d) }));
      const keywords = keywordInsightsFromRows(view.rows.CEREBRO ?? [], view.rows.MAGNET ?? [])
        .sort((a, b) => b.searchVolume - a.searchVolume).slice(0, 20);
      lab = {
        project: { id: view.project.id, name: view.project.name, marketplace: view.project.marketplace },
        slots: view.slots.map((s) => ({ report: s.report, label: s.label, owner: s.owner, active: s.active, lastError: s.lastError, uploads: s.uploads })),
        competitors, top3Share: totalRevenue > 0 ? top3 / totalRevenue : null, xrayCount: xray.length,
        blackBox, keywords, missing: view.build.missing, notes: view.build.notes, signals: view.build.signals,
      };
    }
  }

  let matrix = null;
  if (selectedProduct) {
    const [detail, evaluation, ctx] = await Promise.all([
      ops.productStudy(selectedProduct.productId),
      selectedProduct.evaluationId ? repos.jarvisData.evaluation(selectedProduct.evaluationId) : Promise.resolve(null),
      selectedProduct.evaluationId ? repos.jarvisData.agentContext(selectedProduct.evaluationId, new Date()) : Promise.resolve(null),
    ]);
    matrix = buildMarketMatrix({
      study: detail?.study ? { rows: detail.study.rows, generatedAt: detail.study.generatedAt.toISOString() } : null,
      evaluation: evaluation ? { id: selectedProduct.evaluationId!, unitEconomics: evaluation.result.unitEconomics, fx: ctx?.candidate?.fx ?? null } : null,
      listings: listings.filter((l) => l.productId === selectedProduct.productId).map((l) => ({
        marketplace: l.marketplace, externalId: l.externalId, sellingPrice: l.sellingPrice, currency: l.currency, observation: l.observation,
        fee: l.fee ? { sourceLabel: l.fee.sourceLabel, estimated: l.fee.estimated, totalFees: l.fee.totalFees } : null,
      })),
      gatekeeper: await activePolicy(),
    });
  }
  // Mejora 4 · second demand source: the niche's Xray curve over today's SP-API BSR, next to Helium 10
  const demand = selectedProduct ? await createDemandRuntime().forProduct(selectedProduct.productId) : null;
  // Mejora 5 · the niche's top competitors across its Xray uploads (price, BSR, reviews)
  const watch = selectedNiche ? await createCompetitorWatchRuntime().series(selectedNiche.id) : null;
  return { niches, selectedNiche, lab, products, selectedProduct, matrix, demand, watch };
}
