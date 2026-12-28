import { piecewise, weightedMean } from "../math/interpolate.js";
import { finalize, pct, type MetricFn } from "./common.js";

/** 3 · Unit economics & real net margin on the primary marketplace (knockout gates). */
export const m03UnitEconomics: MetricFn = (ctx) => {
  const p = ctx.policy.unitEconomics;
  const ue = ctx.primary;
  const missing = ue.missing.map((m) => `${ue.marketplace}.${m}`);
  const knockouts = [];
  if (ue.netMargin < p.minNetMargin) {
    knockouts.push({ code: "NET_MARGIN_BELOW_MIN", message: `Margen neto ${pct(ue.netMargin)} < ${pct(p.minNetMargin)} mínimo.` });
  }
  if (ue.roi < p.minRoi) {
    knockouts.push({ code: "ROI_BELOW_MIN", message: `ROI ${pct(ue.roi)} < ${pct(p.minRoi)} mínimo.` });
  }
  const margin = ue.netMargin < p.minNetMargin ? 0 : piecewise(ue.netMargin, p.netMargin);
  const roi = ue.roi < p.minRoi ? 0 : piecewise(ue.roi, p.roi);
  const score = weightedMean([{ value: margin, weight: p.mix.margin }, { value: roi, weight: p.mix.roi }]);
  return finalize("M03_UNIT_ECONOMICS", "Unit economics y margen neto real", ctx, {
    score, missing, knockouts,
    flags: ue.fulfillmentFeeEstimated
      ? [{ code: "FULFILLMENT_FEE_ESTIMATED", severity: "INFO", message: "Tarifa de fulfilment estimada (sin SP-API)." }]
      : [],
    components: { margin, roi },
    observed: {
      marketplace: ue.marketplace, currency: ue.currency, netRevenue: ue.netRevenue, netProfit: ue.netProfit,
      netMargin: ue.netMargin, roi: ue.roi, landedCost: ue.landed.total,
    },
    explanation: `${ue.marketplace}: beneficio ${ue.netProfit.toFixed(2)} ${ue.currency}/ud, margen neto ${pct(ue.netMargin)}, ROI ${pct(ue.roi)}.`,
  });
};
