import { piecewise, weightedMean } from "../math/interpolate.js";
import type { Region } from "../types.js";
import { finalize, type MetricFn } from "./common.js";

/** 7 · Legal, IP & regulatory compliance. */
export const m07Legal: MetricFn = (ctx) => {
  const p = ctx.policy.legal;
  const legal = ctx.input.legal;
  const reqs = ctx.compliance;

  let ip = p.patentScore[legal.patentRisk];
  const flags = [];
  const knockouts = [];
  if (legal.patentRisk === "HIGH") knockouts.push({ code: "PATENT_RISK_HIGH", message: "Riesgo alto de patente activa (USPTO/EUIPO)." });
  if (legal.trademarkConflict) {
    ip *= p.trademarkConflictMultiplier;
    flags.push({ code: "TRADEMARK_CONFLICT", severity: "WARN" as const, message: "Posible conflicto de marca registrada." });
  }
  if (legal.gatedCategory) {
    ip = Math.max(0, ip - p.gatedPenalty);
    flags.push({ code: "GATED_CATEGORY", severity: "INFO" as const, message: "Categoría restringida: requiere aprobación." });
  }
  const notFeasible = reqs.filter((r) => r.status === "NOT_FEASIBLE");
  for (const r of notFeasible) knockouts.push({ code: `CERT_NOT_FEASIBLE_${r.code}`, message: `Certificación inviable: ${r.title} (${r.region}).` });

  const perRegion = new Map<Region, number>();
  for (const r of reqs) {
    if (p.baselineCodes.includes(r.code) || r.status === "OBTAINED") continue;
    perRegion.set(r.region, (perRegion.get(r.region) ?? 0) + 1);
  }
  const burdenCount = Math.max(0, ...perRegion.values());
  const burden = piecewise(burdenCount, p.burden);
  return finalize("M07_LEGAL_COMPLIANCE", "Riesgo legal, IP y compliance", ctx, {
    score: weightedMean([{ value: ip, weight: p.mix.ip }, { value: burden, weight: p.mix.burden }]),
    knockouts, flags, components: { ip, burden },
    observed: {
      patentRisk: legal.patentRisk, trademarkConflict: legal.trademarkConflict, gatedCategory: legal.gatedCategory,
      requirements: reqs.length, pendingNonBaselineMaxPerRegion: burdenCount, notFeasible: notFeasible.length,
    },
    explanation: `Patente ${legal.patentRisk}; ${reqs.length} requisitos (${burdenCount} pendientes no-base en la región más exigente).`,
  });
};
