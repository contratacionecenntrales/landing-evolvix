import { scoreFactory, unitCostUsd } from "../analysis/scoring.js";
import type { FactoryOffer, Finding, ItemScore } from "../types.js";
import { finalizeReport, settle, type ScoutContext } from "./common.js";

/** Alibaba & 1688 Factory Radar: offers → MOQ filter → factory score; unit cost in USD at MOQ for screening. */
export async function factoryScout(ctx: ScoutContext) {
  const p = ctx.policy.factory;
  const errors: Array<{ step: string; message: string }> = [];
  const jobs = ctx.plan.keywords.flatMap((kw) => (["ALIBABA", "1688"] as const).map((platform) => ({
    step: `${platform} «${kw}»`,
    run: async () => {
      ctx.log(`→ ${platform === "ALIBABA" ? "Alibaba.com" : "1688.com"}: «${kw}»`);
      const items = await ctx.sources.factory(kw, platform, (s) => ctx.log(`… colección ${platform}: ${s}`));
      ctx.log(`← ${platform}: ${items.length} ofertas`);
      return items;
    },
  })));
  const results = await settle(jobs, errors, (d, t) => ctx.progress(0.1 + 0.7 * (d / t), `${d}/${t} plataformas`));
  if (!results.length) throw new Error(`Alibaba y 1688 fallaron: ${errors.map((e) => e.message).join(" · ")}`);

  const byId = new Map<string, FactoryOffer>();
  for (const r of results) for (const o of r.value) if (!byId.has(o.id)) byId.set(o.id, o);
  const fetched = [...byId.values()];
  const kept = fetched.filter((o) => o.moq <= p.maxMoq);
  const dropped = fetched.filter((o) => o.moq > p.maxMoq);
  if (dropped.length) ctx.log(`✕ ruido: ${dropped.length} ofertas con MOQ > ${p.maxMoq}`);

  const scores: Record<string, ItemScore> = {};
  const unitCost: Record<string, number> = {};
  for (const o of kept) {
    scores[o.id] = scoreFactory(o, ctx.policy);
    unitCost[o.id] = Math.round(unitCostUsd(o, o.moq, ctx.policy) * 100) / 100;
  }
  const ranked = [...kept].sort((a, b) => scores[b.id]!.score - scores[a.id]!.score || a.id.localeCompare(b.id));
  const findings: Finding[] = ranked.slice(0, 6).filter((o) => scores[o.id]!.score >= 0.6).map((o) => ({
    id: `factory-${o.id}`, severity: "OPPORTUNITY" as const, title: `${o.newArrival ? "Novedad de fábrica" : "Fábrica sólida"}: ${o.title}`,
    detail: `${o.platform} · ${o.supplierName} (${o.supplierYears} años${o.verified ? ", verificado" : ""}${o.tradeAssurance ? ", Trade Assurance" : ""}) · ` +
      `MOQ ${o.moq} · ${o.currency === "CNY" ? `${o.priceTiers[0]!.price} CNY ${o.incoterm} ≈ ` : ""}$${unitCost[o.id]!.toFixed(2)} ${o.incoterm}` +
      `${o.productionDays !== null ? ` · ${o.productionDays} días de producción` : ""}${o.oem || o.privateLabel ? " · OEM / marca propia" : ""}`,
    evidence: [o.id], metrics: { unitCostUsd: unitCost[o.id]!, moq: o.moq, productionDays: o.productionDays, score: scores[o.id]!.score },
  }));
  const exw = kept.filter((o) => o.incoterm === "EXW");
  if (exw.length) findings.push({ id: "exw", severity: "INFO", title: "Precios EXW (1688): falta el transporte hasta el puerto",
    detail: "Para comparar con FOB, sumar el flete interior y el despacho de exportación.", evidence: exw.map((o) => o.id), metrics: {} });
  ctx.progress(0.95, "informe listo");
  ctx.log(`✓ ${kept.length} ofertas válidas`);
  return finalizeReport(ctx, {
    kind: "FACTORY", sources: kept.map((o) => o.source), items: ranked, scores, findings, errors, markets: ["CN"],
    stats: { fetched: fetched.length, kept: kept.length, dropped: dropped.length ? { [`MOQ > ${p.maxMoq}`]: dropped.length } : {} },
    extra: { unitCostUsd: unitCost, droppedExamples: dropped.map((o) => ({ name: o.title, reason: `MOQ ${o.moq} (> ${p.maxMoq})` })) },
  });
}
