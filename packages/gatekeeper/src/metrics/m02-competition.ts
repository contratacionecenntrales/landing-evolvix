import { piecewise, weightedMean } from "../math/interpolate.js";
import { sum } from "../math/stats.js";
import { finalize, pct, type MetricFn } from "./common.js";

/** 2 · Saturation & competitive barrier. */
export const m02Competition: MetricFn = (ctx) => {
  const p = ctx.policy.competition;
  const comps = ctx.input.signals.competitors;
  if (comps.length === 0) {
    return finalize("M02_COMPETITION", "Saturación y barrera competitiva", ctx, {
      score: undefined, missing: ["signals.competitors"], explanation: "Sin datos de competidores (Xray).",
    });
  }
  const sellersOver = comps.filter((c) => c.reviews > p.reviewThreshold).length;
  const revenues = comps.map((c) => c.monthlyRevenue).sort((a, b) => b - a);
  const totalRevenue = sum(revenues);
  const top3Share = totalRevenue > 0 ? sum(revenues.slice(0, 3)) / totalRevenue : 1;
  const brandShare = comps.filter((c) => c.isEstablishedBrand).length / comps.length;
  const amazonRetail = comps.some((c) => c.isAmazonRetail);

  const sellers = piecewise(sellersOver, p.sellersOver);
  const top3 = piecewise(top3Share, p.top3Share);
  const brands = piecewise(brandShare, p.brandShare);
  let score = weightedMean([
    { value: sellers, weight: p.mix.sellers },
    { value: top3, weight: p.mix.top3 },
    { value: brands, weight: p.mix.brands },
  ])!;
  const flags = [];
  if (amazonRetail) {
    score *= p.amazonRetailMultiplier;
    flags.push({ code: "AMAZON_RETAIL_PRESENT", severity: "WARN" as const, message: "Amazon Retail vende en la página 1." });
  }
  return finalize("M02_COMPETITION", "Saturación y barrera competitiva", ctx, {
    score, flags,
    components: { sellers, top3, brands },
    observed: { competitors: comps.length, sellersOverReviewThreshold: sellersOver, top3Share, brandShare, amazonRetail },
    explanation: `${sellersOver}/${comps.length} vendedores con >${p.reviewThreshold} reviews; Top 3 = ${pct(top3Share)} ingresos; marcas ${pct(brandShare)}` +
      (amazonRetail ? "; Amazon Retail presente" : ""),
  });
};
