import { piecewise, weightedMean } from "../math/interpolate.js";
import { coefficientOfVariation, median, percentile } from "../math/stats.js";
import { finalize, pct, type MetricFn } from "./common.js";

/** 10 · Price elasticity: first-page price dispersion and premium positioning headroom. */
export const m10PriceElasticity: MetricFn = (ctx) => {
  const p = ctx.policy.priceElasticity;
  const prices = ctx.input.signals.competitors.map((c) => c.price).filter((x) => x > 0);
  if (prices.length < 3) {
    return finalize("M10_PRICE_ELASTICITY", "Elasticidad de precio", ctx, {
      score: undefined, missing: ["signals.competitors[].price (≥3)"], explanation: "Menos de 3 precios en página 1.",
    });
  }
  const cvValue = coefficientOfVariation(prices);
  const med = median(prices);
  const p75 = percentile(prices, 0.75);
  const p90 = percentile(prices, 0.9);
  const premiumValue = (p75 - med) / med;
  const ourPrice = ctx.primary.grossPrice;
  const ourPercentile = prices.filter((x) => x < ourPrice).length / prices.length;
  const dispersion = piecewise(cvValue, p.dispersionCv);
  const premium = piecewise(premiumValue, p.premiumHeadroom);
  const flags = ourPrice > p90
    ? [{ code: "PRICED_ABOVE_P90", severity: "WARN" as const, message: `Precio objetivo ${ourPrice} > P90 del mercado (${p90.toFixed(2)}).` }]
    : [];
  return finalize("M10_PRICE_ELASTICITY", "Elasticidad de precio", ctx, {
    score: weightedMean([{ value: dispersion, weight: p.mix.dispersion }, { value: premium, weight: p.mix.premium }]),
    flags, components: { dispersion, premium },
    observed: { priceCv: cvValue, median: med, p75, p90, premiumHeadroom: premiumValue, ourPrice, ourPricePercentile: ourPercentile },
    explanation: `CV precios ${cvValue.toFixed(2)}, mediana ${med.toFixed(2)}, P75 +${pct(premiumValue)} sobre mediana; nuestro precio en percentil ${pct(ourPercentile, 0)}.`,
  });
};
