import { buildSignals } from "@evolvix/connectors";
import type { Finding } from "../types.js";
import { finalizeReport, SkipScout, type ScoutContext } from "./common.js";

export interface Helium10Item { id: string; type: "COMPETITOR" | "KEYWORD"; title: string; asin?: string; price?: number; reviews?: number; monthlyRevenue?: number; isAmazonRetail?: boolean; searchVolume?: number; cpc?: number }

/** Agente Hunter (Helium 10): competition of the niche's Amazon US page 1 (Xray) and keywords (Cerebro/Magnet). */
export async function hunterScout(ctx: ScoutContext) {
  if (!ctx.plan.projectId) throw new SkipScout("la misión no tiene nicho con informes de Helium 10 (elige uno en el formulario)");
  if (!ctx.helium10) throw new SkipScout("sin acceso a los informes de Helium 10");
  ctx.log("→ informes activos de Helium 10 del nicho");
  const data = await ctx.helium10(ctx.plan.projectId);
  if (!data || (!data.xray?.length && !data.cerebro?.length && !data.magnet?.length)) throw new SkipScout("el nicho no tiene informes de Helium 10 subidos");
  ctx.progress(0.5, `nicho «${data.projectName}»`);
  const s = buildSignals({ ...(data.xray ? { xray: data.xray } : {}), ...(data.cerebro ? { cerebro: data.cerebro } : {}), ...(data.magnet ? { magnet: data.magnet } : {}), ...(data.establishedBrands ? { establishedBrands: data.establishedBrands } : {}) });
  const titles = new Map((data.xray ?? []).map((r) => [String(r.data.asin), String(r.data.title ?? r.data.asin)]));
  const competitors = s.signals.competitors ?? [];
  const keywords = s.signals.keywords ?? [];
  const items: Helium10Item[] = [
    ...competitors.map((c, i) => ({ id: `h10-${c.asin ?? i}`, type: "COMPETITOR" as const, title: titles.get(c.asin ?? "") ?? c.asin ?? `#${i + 1}`,
      ...(c.asin ? { asin: c.asin } : {}), price: c.price, reviews: c.reviews, monthlyRevenue: c.monthlyRevenue, isAmazonRetail: c.isAmazonRetail })),
    ...keywords.map((k) => ({ id: `kw-${k.keyword.replace(/\s+/g, "-")}`, type: "KEYWORD" as const, title: k.keyword, searchVolume: k.searchVolume, cpc: k.cpc })),
  ];
  ctx.log(`← Xray: ${competitors.length} competidores · Cerebro/Magnet: ${keywords.length} keywords`);
  const revenue = competitors.map((c) => c.monthlyRevenue);
  const total = revenue.reduce((a, b) => a + b, 0);
  const top3Share = total > 0 ? [...revenue].sort((a, b) => b - a).slice(0, 3).reduce((a, b) => a + b, 0) / total : null;
  const avgReviews = competitors.length ? competitors.reduce((a, c) => a + c.reviews, 0) / competitors.length : null;
  const summary = { competitors: competitors.length, avgReviews: avgReviews === null ? null : Math.round(avgReviews), top3Share: top3Share === null ? null : Math.round(top3Share * 1e4) / 1e4,
    monthlyUnits: s.signals.monthlyUnits ?? null, keywords: keywords.length };
  const findings: Finding[] = [];
  const compIds = items.filter((i) => i.type === "COMPETITOR").map((i) => i.id);
  if (compIds.length) findings.push({ id: "niche", severity: "INFO", title: `Página 1 de Amazon US: ${competitors.length} competidores`,
    detail: `Media de ${summary.avgReviews} reseñas; el top 3 se lleva el ${top3Share === null ? "—" : (top3Share * 100).toFixed(0)} % de los ingresos; vendedor típico ${summary.monthlyUnits ?? "—"} uds/mes`,
    evidence: compIds, metrics: summary });
  const retail = items.filter((i) => i.isAmazonRetail);
  if (retail.length) findings.push({ id: "retail", severity: "RISK", title: "Amazon Retail en la página 1", detail: retail.map((r) => r.title).join(" · "), evidence: retail.map((r) => r.id), metrics: {} });
  const kwIds = items.filter((i) => i.type === "KEYWORD").sort((a, b) => (b.searchVolume ?? 0) - (a.searchVolume ?? 0)).slice(0, 5);
  if (kwIds.length) findings.push({ id: "keywords", severity: "INFO", title: "Keywords con más volumen", detail: kwIds.map((k) => `${k.title} (${k.searchVolume?.toLocaleString("es-ES")}, CPC $${k.cpc?.toFixed(2)})`).join(" · "), evidence: kwIds.map((k) => k.id), metrics: {} });
  ctx.progress(0.95, "informe listo");
  ctx.log(`✓ contexto del nicho «${data.projectName}» listo`);
  return finalizeReport(ctx, {
    kind: "HELIUM10", sources: ["HELIUM10"], items, scores: {}, findings, errors: [], markets: ["US"],
    stats: { fetched: items.length, kept: items.length, dropped: {} }, extra: { summary, projectName: data.projectName, missing: s.missing, notes: s.notes },
  });
}
