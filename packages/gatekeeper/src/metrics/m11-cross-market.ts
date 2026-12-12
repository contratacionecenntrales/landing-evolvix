import { piecewise } from "../math/interpolate.js";
import { MARKETPLACE_PROFILES } from "../finance/fee-schedules/marketplaces.js";
import { finalize, pct, type MetricFn } from "./common.js";

/** 11 · Cross-market scalability across Amazon/TikTok/Walmart US and Amazon EU/UK. */
export const m11CrossMarket: MetricFn = (ctx) => {
  const p = ctx.policy.crossMarket;
  const blockedRegions = new Set(ctx.compliance.filter((r) => r.status === "NOT_FEASIBLE").map((r) => r.region));
  const rows = ctx.economics.map((ue) => {
    const region = MARKETPLACE_PROFILES[ue.marketplace].region;
    const viable = ue.complete && ue.netMargin >= p.minNetMargin && ue.roi >= p.minRoi && !blockedRegions.has(region);
    return { marketplace: ue.marketplace, viable, complete: ue.complete, netMargin: ue.netMargin };
  });
  const viableCount = rows.filter((r) => r.viable).length;
  const share = viableCount / rows.length;
  const flags = [];
  if (rows.length === 1) flags.push({ code: "SINGLE_MARKET", severity: "INFO" as const, message: "Solo se evaluó un marketplace." });
  for (const r of rows.filter((x) => !x.complete)) {
    flags.push({ code: `INCOMPLETE_${r.marketplace}`, severity: "INFO" as const, message: `${r.marketplace}: faltan tarifas, no computa como viable.` });
  }
  return finalize("M11_CROSS_MARKET", "Escalabilidad cross-market", ctx, {
    score: piecewise(share, p.viableShare), flags,
    components: { viableShare: share },
    observed: Object.fromEntries(rows.map((r) => [r.marketplace, r.viable ? `VIABLE ${pct(r.netMargin)}` : `NO ${Number.isFinite(r.netMargin) ? pct(r.netMargin) : ""}`.trim()])),
    explanation: `${viableCount}/${rows.length} marketplaces viables (margen ≥ ${pct(p.minNetMargin, 0)}, ROI ≥ ${pct(p.minRoi, 0)}).`,
  });
};
