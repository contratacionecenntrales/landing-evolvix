import { piecewise, weightedMean } from "../math/interpolate.js";
import { finalize, pct, type MetricFn } from "./common.js";

/** 1 · Demand & sales velocity: units/month, BSR trend (90d vs 365d), TikTok trend growth. */
export const m01Demand: MetricFn = (ctx) => {
  const p = ctx.policy.demand;
  const s = ctx.input.signals;
  const missing: string[] = [];
  if (!(s.monthlyUnits >= 0)) missing.push("signals.monthlyUnits");
  if (!(s.bsr365dAvg > 0) || !(s.bsr90dAvg > 0)) missing.push("signals.bsr90dAvg/bsr365dAvg");

  const units = piecewise(s.monthlyUnits, p.monthlyUnits);
  const bsrRatio = s.bsr365dAvg > 0 ? s.bsr90dAvg / s.bsr365dAvg : NaN;
  const bsrTrend = Number.isFinite(bsrRatio) ? piecewise(bsrRatio, p.bsrTrendRatio) : undefined;
  const tiktok = s.tiktokTrendGrowth30d === undefined ? undefined : piecewise(s.tiktokTrendGrowth30d, p.tiktokGrowth);

  const score = weightedMean([
    { value: units, weight: p.mix.units },
    { value: bsrTrend, weight: p.mix.bsrTrend },
    { value: tiktok, weight: p.mix.tiktok },
  ]);
  const flags = tiktok === undefined
    ? [{ code: "NO_TIKTOK_TREND", severity: "INFO" as const, message: "TikTok trend not supplied; weight redistributed." }]
    : [];
  return finalize("M01_DEMAND", "Demanda y velocidad de ventas", ctx, {
    score, missing, flags,
    components: { units, bsrTrend, tiktok },
    observed: {
      monthlyUnits: s.monthlyUnits, bsr90dAvg: s.bsr90dAvg, bsr365dAvg: s.bsr365dAvg,
      bsrTrendRatio: Number.isFinite(bsrRatio) ? bsrRatio : null,
      tiktokTrendGrowth30d: s.tiktokTrendGrowth30d ?? null,
    },
    explanation: `${s.monthlyUnits} uds/mes; BSR 90d/365d = ${Number.isFinite(bsrRatio) ? bsrRatio.toFixed(2) : "n/a"}` +
      (s.tiktokTrendGrowth30d !== undefined ? `; TikTok ${pct(s.tiktokTrendGrowth30d)} (30d)` : ""),
  });
};
