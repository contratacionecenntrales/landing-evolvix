import { growth7d, hookBreakdown, scoreTikTok } from "../analysis/scoring.js";
import type { IntelMarket } from "../policy.js";
import type { Finding, ItemScore, TikTokProduct } from "../types.js";
import { finalizeReport, pct, settle, SkipScout, type ScoutContext } from "./common.js";

/**
 * TikTok Shop & Viral Spy: products per market (US, UK, ES, DE) → noise filter (daily sales) →
 * viral score (velocity, growth, creators, affiliate commission, engagement) → 3-second hook patterns.
 */
export async function tiktokScout(ctx: ScoutContext) {
  const p = ctx.policy;
  const markets = p.tiktok.markets.filter((m) => ctx.plan.markets.includes(m));
  if (!markets.length) throw new SkipScout(`ningún mercado de TikTok Shop (${p.tiktok.markets.join(", ")}) en la misión`);
  const errors: Array<{ step: string; message: string }> = [];
  const jobs = ctx.plan.keywords.flatMap((kw) => markets.map((m: IntelMarket) => ({
    step: `TikTok Shop ${m} «${kw}»`,
    run: async () => {
      ctx.log(`→ TikTok Shop ${m}: buscando «${kw}»`);
      const items = await ctx.sources.tiktok(kw, m);
      ctx.log(`← TikTok Shop ${m}: ${items.length} productos`);
      return items;
    },
  })));
  const results = await settle(jobs, errors, (d, t) => ctx.progress(0.1 + 0.7 * (d / t), `${d}/${t} mercados`));
  if (!results.length) throw new Error(`todas las consultas a TikTok Shop fallaron: ${errors.map((e) => e.message).join(" · ")}`);

  const byId = new Map<string, TikTokProduct>();
  for (const r of results) for (const it of r.value) if (!byId.has(it.id)) byId.set(it.id, it);
  const fetched = [...byId.values()];
  const minDaily = p.tiktok.minDailySales;
  const kept = fetched.filter((x) => x.sales7d / 7 >= minDaily);
  const droppedItems = fetched.filter((x) => x.sales7d / 7 < minDaily);
  if (droppedItems.length) ctx.log(`✕ ruido: ${droppedItems.length} productos con menos de ${minDaily} ventas/día`);

  const scores: Record<string, ItemScore> = {};
  const hooksByProduct: Record<string, Record<string, number>> = {};
  const hookTotals: Record<string, number> = {};
  for (const it of kept) {
    scores[it.id] = scoreTikTok(it, p);
    hooksByProduct[it.id] = hookBreakdown(it.topVideos, p);
    for (const [k, v] of Object.entries(hooksByProduct[it.id]!)) hookTotals[k] = (hookTotals[k] ?? 0) + v;
  }
  const ranked = [...kept].sort((a, b) => scores[b.id]!.score - scores[a.id]!.score);
  const findings: Finding[] = ranked.filter((x) => scores[x.id]!.score >= p.tiktok.viralThreshold).slice(0, 6).map((x) => ({
    id: `viral-${x.id}`, severity: "OPPORTUNITY" as const,
    title: `Explosivo en TikTok Shop ${x.market}: ${x.title}`,
    detail: `${Math.round(x.sales7d / 7)} ventas/día (${growth7d(x) >= 0 ? "+" : ""}${pct(growth7d(x))} semana contra semana), ${x.creators} creadores` +
      (x.commissionRate !== null ? `, comisión de afiliado ${pct(x.commissionRate)}` : ""),
    evidence: [x.id],
    metrics: { score: scores[x.id]!.score, dailySales: Math.round(x.sales7d / 7), growth7d: Number(growth7d(x).toFixed(4)), creators: x.creators, commissionRate: x.commissionRate },
  }));
  const topHook = Object.entries(hookTotals).sort((a, b) => b[1] - a[1])[0];
  if (topHook) {
    const ev = kept.filter((x) => (hooksByProduct[x.id]![topHook[0]] ?? 0) > 0).map((x) => x.id);
    findings.push({ id: "hooks", severity: "INFO", title: `Hook dominante en los primeros 3 s: ${topHook[0]}`,
      detail: Object.entries(hookTotals).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ×${v}`).join(" · "), evidence: ev, metrics: { videos: topHook[1] } });
  }
  const highCommission = kept.filter((x) => (x.commissionRate ?? 0) > 0.25);
  if (highCommission.length) findings.push({ id: "commission-high", severity: "RISK", title: "Comisión de afiliado por encima del 25 %",
    detail: "Los vendedores pagan mucho a los creadores: el margen real será menor que el aparente.", evidence: highCommission.map((x) => x.id), metrics: {} });
  ctx.progress(0.95, "informe listo");
  ctx.log(`✓ ${kept.length} productos válidos, ${findings.filter((f) => f.severity === "OPPORTUNITY").length} explosivos`);

  return finalizeReport(ctx, {
    kind: "TIKTOK", sources: kept.map((x) => x.source), items: ranked, scores, findings, errors, markets,
    stats: { fetched: fetched.length, kept: kept.length, dropped: droppedItems.length ? { [`menos de ${minDaily} ventas/día`]: droppedItems.length } : {} },
    extra: { hooks: hookTotals, hooksByProduct, droppedExamples: droppedItems.map((x) => ({ name: x.title, reason: `${Math.round(x.sales7d / 7)} ventas/día (< ${minDaily})` })) },
  });
}
