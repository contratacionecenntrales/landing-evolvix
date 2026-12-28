import { piecewise } from "../math/interpolate.js";
import { coefficientOfVariation } from "../math/stats.js";
import { finalize, type MetricFn } from "./common.js";

/**
 * 12 · Replenishment lead time = manufacturing + transit + FC receiving.
 * Also derives the reorder point: ROP = d·LT + z·σd·√LT, with σd ≈ CV(12m) · d.
 */
export const m12LeadTime: MetricFn = (ctx) => {
  const p = ctx.policy.leadTime;
  const src = ctx.input.sourcing;
  const transit = src.incoterm === "DDP" ? src.ddpTransitDays : src.freight?.transitDays;
  if (transit === undefined) {
    return finalize("M12_LEAD_TIME", "Velocidad de reposición (lead time)", ctx, {
      score: undefined, missing: ["sourcing.freight.transitDays / ddpTransitDays"], explanation: "Sin tiempo de tránsito.",
    });
  }
  const total = src.manufacturingDays + transit + p.receivingDays;
  const knockouts = total > p.knockoutDays
    ? [{ code: "LEAD_TIME_EXCESSIVE", message: `Lead time ${total} d > ${p.knockoutDays} d.` }]
    : [];
  const flags = total > p.idealMaxDays
    ? [{ code: "LEAD_TIME_ABOVE_IDEAL", severity: "INFO" as const, message: `Lead time ${total} d > ideal ${p.idealMaxDays} d.` }]
    : [];
  const daily = ctx.input.signals.monthlyUnits / 30;
  const series = ctx.input.signals.monthlySales12m;
  const cv = series.length === 12 && series.some((x) => x > 0) ? coefficientOfVariation(series) : 0;
  const safetyStock = p.serviceLevelZ * cv * daily * Math.sqrt(total);
  const reorderPoint = daily * total + safetyStock;
  return finalize("M12_LEAD_TIME", "Velocidad de reposición (lead time)", ctx, {
    score: piecewise(total, p.totalDays), knockouts, flags,
    components: { leadTime: piecewise(total, p.totalDays) },
    observed: {
      manufacturingDays: src.manufacturingDays, transitDays: transit, receivingDays: p.receivingDays, totalDays: total,
      dailyUnits: daily, safetyStockUnits: Math.ceil(safetyStock), reorderPointUnits: Math.ceil(reorderPoint),
    },
    explanation: `Fabricación ${src.manufacturingDays} d + tránsito ${transit} d + recepción ${p.receivingDays} d = ${total} d; punto de pedido ≈ ${Math.ceil(reorderPoint)} uds.`,
  });
};
