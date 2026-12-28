import { piecewise, weightedMean } from "../math/interpolate.js";
import { coefficientOfVariation, sum } from "../math/stats.js";
import { finalize, pct, type MetricFn } from "./common.js";

/** 4 · Seasonality & stability: CV of 12-month sales and peak-month concentration. */
export const m04Seasonality: MetricFn = (ctx) => {
  const p = ctx.policy.seasonality;
  const series = ctx.input.signals.monthlySales12m;
  if (series.length !== 12 || sum(series) <= 0) {
    return finalize("M04_SEASONALITY", "Estacionalidad y estabilidad", ctx, {
      score: undefined, missing: ["signals.monthlySales12m (12 meses > 0)"], explanation: "Serie de 12 meses incompleta.",
    });
  }
  const cvValue = coefficientOfVariation(series);
  const peakShare = Math.max(...series) / sum(series);
  const cv = piecewise(cvValue, p.cv);
  const peak = piecewise(peakShare, p.peakShare);
  const flags = peakShare > p.spikePeakShare
    ? [{ code: "SINGLE_MONTH_SPIKE", severity: "WARN" as const, message: `Un solo mes concentra ${pct(peakShare)} de las ventas anuales.` }]
    : [];
  return finalize("M04_SEASONALITY", "Estacionalidad y estabilidad", ctx, {
    score: weightedMean([{ value: cv, weight: p.mix.cv }, { value: peak, weight: p.mix.peak }]),
    flags, components: { cv, peak },
    observed: { coefficientOfVariation: cvValue, peakMonthShare: peakShare },
    explanation: `CV 12m = ${cvValue.toFixed(2)}; mes pico = ${pct(peakShare)} del año (uniforme = 8.3%).`,
  });
};
