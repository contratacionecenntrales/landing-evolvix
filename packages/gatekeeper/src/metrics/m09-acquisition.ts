import { piecewise, weightedMean } from "../math/interpolate.js";
import { sum } from "../math/stats.js";
import { finalize, pct, type MetricFn } from "./common.js";

/**
 * 9 · Customer acquisition cost.
 * Break-even ACOS = pre-ad profit / gross price. Expected ACOS = CPC / (CVR × price),
 * with CPC volume-weighted over the top-N keywords.
 */
export const m09Acquisition: MetricFn = (ctx) => {
  const p = ctx.policy.acquisition;
  const s = ctx.input.signals;
  const ue = ctx.primary;
  const top = [...s.keywords].sort((a, b) => b.searchVolume - a.searchVolume).slice(0, p.topKeywords);
  const volume = sum(top.map((k) => k.searchVolume));
  if (top.length === 0 || volume <= 0 || !(s.ppcConversionRate > 0)) {
    return finalize("M09_ACQUISITION_COST", "Coste de adquisición (PPC / Ads)", ctx, {
      score: undefined,
      missing: [
        ...(top.length === 0 || volume <= 0 ? ["signals.keywords"] : []),
        ...(s.ppcConversionRate > 0 ? [] : ["signals.ppcConversionRate"]),
      ],
      explanation: "Sin datos de keywords / conversión.",
    });
  }
  const weightedCpc = sum(top.map((k) => k.cpc * k.searchVolume)) / volume;
  const costPerOrder = weightedCpc / s.ppcConversionRate;
  const expectedAcos = costPerOrder / ue.grossPrice;
  const headroomValue = ue.breakEvenAcos - expectedAcos;
  const headroom = piecewise(headroomValue, p.acosHeadroom);
  const vol = piecewise(volume, p.topKeywordsVolume);
  const flags = headroomValue < 0
    ? [{ code: "ACOS_ABOVE_BREAK_EVEN", severity: "WARN" as const, message: `ACOS esperado ${pct(expectedAcos)} > break-even ${pct(ue.breakEvenAcos)}.` }]
    : [];
  return finalize("M09_ACQUISITION_COST", "Coste de adquisición (PPC / Ads)", ctx, {
    score: weightedMean([{ value: headroom, weight: p.mix.headroom }, { value: vol, weight: p.mix.volume }]),
    flags, components: { headroom, volume: vol },
    observed: {
      weightedCpc, ppcConversionRate: s.ppcConversionRate, costPerOrder, expectedAcos,
      breakEvenAcos: ue.breakEvenAcos, acosHeadroom: headroomValue, topKeywordsVolume: volume,
    },
    explanation: `CPC ponderado ${weightedCpc.toFixed(2)}, CVR ${pct(s.ppcConversionRate)} → ACOS esperado ${pct(expectedAcos)} vs break-even ${pct(ue.breakEvenAcos)}; volumen top ${top.length} KW = ${volume}.`,
  });
};
