import { clamp, piecewise, weightedMean } from "../math/interpolate.js";
import { mean } from "../math/stats.js";
import { finalize, pct, type MetricFn } from "./common.js";

/** 8 · Differentiation opportunity from 1–3★ review mining. */
export const m08Differentiation: MetricFn = (ctx) => {
  const p = ctx.policy.differentiation;
  const reviews = ctx.input.reviews;
  const comps = ctx.input.signals.competitors;
  const maxFix = p.maxFixCostShareOfCogs * ctx.input.sourcing.unitCost;
  const viable = reviews?.defectClusters.filter((c) => c.solvable && c.fixCostPerUnit <= maxFix) ?? [];
  const coverageValue = clamp(viable.reduce((s, c) => s + c.shareOfNegativeReviews, 0));
  const coverage = reviews ? piecewise(coverageValue, p.solvableCoverage) : undefined;
  const avgRating = comps.length ? mean(comps.map((c) => c.rating)) : undefined;
  const rating = avgRating === undefined ? undefined : piecewise(avgRating, p.competitorAvgRating);
  return finalize("M08_DIFFERENTIATION", "Oportunidad de diferenciación (review mining)", ctx, {
    score: weightedMean([{ value: coverage, weight: p.mix.coverage }, { value: rating, weight: p.mix.rating }]),
    missing: reviews ? [] : ["reviews"],
    components: { coverage, rating },
    observed: {
      viableDefects: viable.map((c) => c.theme).join(" | ") || null,
      solvableCoverage: coverageValue, competitorAvgRating: avgRating ?? null, maxFixCostPerUnit: maxFix,
    },
    explanation: `${viable.length} defectos solucionables cubren ${pct(coverageValue)} de reseñas negativas; rating medio competencia ${avgRating?.toFixed(2) ?? "n/a"}.`,
  });
};
