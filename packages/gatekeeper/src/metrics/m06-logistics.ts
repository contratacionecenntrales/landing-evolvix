import { clamp } from "../math/interpolate.js";
import { finalize, type MetricFn } from "./common.js";

/** 6 · Logistics complexity: size tier, weight, fragility, hazmat. */
export const m06Logistics: MetricFn = (ctx) => {
  const p = ctx.policy.logistics;
  const a = ctx.input.product.attributes;
  const t = ctx.sizeTier;
  let tierScore = p.tierScore[t.tier];
  if (t.tier === "LARGE_STANDARD" && t.shippingWeightLb > p.heavyLargeStandardLb) {
    tierScore = Math.min(tierScore, p.heavyLargeStandardScore);
  }
  const penalties: Record<string, number> = {};
  if (a.fragile) penalties.fragile = p.fragilePenalty;
  if (a.containsLiquid) penalties.liquid = p.liquidPenalty;
  if (a.containsBattery) penalties.battery = a.lithiumBattery ? p.lithiumPenalty : p.batteryPenalty;
  if (a.containsChemicals) penalties.chemicals = p.hazmatChemicalPenalty;
  if (a.aerosol) penalties.aerosol = p.aerosolPenalty;
  const totalPenalty = Object.values(penalties).reduce((x, y) => x + y, 0);

  const oversize = t.tier === "LARGE_BULKY" || t.tier === "EXTRA_LARGE";
  const knockouts = oversize && !p.allowOversize
    ? [{ code: "OVERSIZE", message: `Tamaño ${t.tier} no permitido por la política.` }]
    : [];
  const flags = [];
  if (a.lithiumBattery || a.aerosol || a.containsChemicals) {
    flags.push({ code: "HAZMAT_REVIEW", severity: "WARN" as const, message: "Requiere revisión de mercancía peligrosa (dangerous goods)." });
  }
  return finalize("M06_LOGISTICS", "Complejidad logística", ctx, {
    score: clamp(tierScore - totalPenalty), knockouts, flags,
    components: { tier: tierScore, penalty: totalPenalty },
    observed: {
      sizeTier: t.tier, unitWeightLb: t.unitWeightLb, dimWeightLb: t.dimWeightLb, shippingWeightLb: t.shippingWeightLb,
      longestSideIn: t.sidesIn[0], ...Object.fromEntries(Object.keys(penalties).map((k) => [`penalty_${k}`, true])),
    },
    explanation: `${t.tier}, peso facturable ${t.shippingWeightLb.toFixed(2)} lb` +
      (Object.keys(penalties).length ? `; penalizaciones: ${Object.keys(penalties).join(", ")}` : ""),
  });
};
