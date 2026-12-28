import { PORTFOLIO_POLICY, ROUND_LABEL, type PortfolioPolicy, type PortfolioResult } from "@evolvix/gatekeeper";
import type { DetectedAlert } from "./alerts.js";
import { OPS_POLICY, type OpsPolicy } from "./policy.js";

/**
 * Weekly watch of the pipeline under stress (F8): the pipeline is re-run through the bulk analysis
 * (`evaluatePortfolio`) and compared with the previous pipeline round. Pure: the alerts come only from
 * the two results and the policies.
 */
export type PortfolioAlertKind = "FINALIST_LOST" | "NEW_FINALIST" | "CUSHION_ERODED" | "SCENARIO_BROKEN" | "CUSHION_THIN";
export const PORTFOLIO_ALERT_KINDS: readonly PortfolioAlertKind[] = ["FINALIST_LOST", "NEW_FINALIST", "CUSHION_ERODED", "SCENARIO_BROKEN", "CUSHION_THIN"];

const pct = (x: number) => `${(x * 100).toFixed(1).replace(".", ",")} %`;
const pts = (x: number) => `${(x * 100).toFixed(1).replace(".", ",")} pp`;
const money = (x: number, c: string) => `${x.toFixed(2).replace(".", ",")} ${c}`;

export interface PortfolioWatchContext {
  /** Bulk-analysis run of this round (linked from every alert). */
  portfolioRunId: string;
  /** Products covered by the round: in a pipeline round the candidate id is the product id. */
  productIds: readonly string[];
}

export function portfolioAlerts(
  prev: Pick<PortfolioResult, "entries"> | null, next: Pick<PortfolioResult, "entries">, ctx: PortfolioWatchContext,
  policy: OpsPolicy = OPS_POLICY, pp: PortfolioPolicy = PORTFOLIO_POLICY,
): DetectedAlert[] {
  const w = policy.portfolioWatch;
  const covered = new Set(ctx.productIds);
  const before = new Map((prev?.entries ?? []).map((e) => [e.candidateId, e]));
  const out: DetectedAlert[] = [];
  for (const e of next.entries) {
    if (!covered.has(e.candidateId)) continue;
    const p = before.get(e.candidateId);
    const bp = e.breakingPoints;
    const base = { productId: e.candidateId, listingId: null, marketplace: e.primaryMarketplace };
    const link = { portfolioRunId: ctx.portfolioRunId, candidateId: e.candidateId };

    if (p?.finalist && !e.finalist) {
      const round = e.eliminatedIn ? ROUND_LABEL[e.eliminatedIn] : "—";
      const reason = e.rounds.find((r) => !r.passed)?.reason ?? "";
      out.push({ ...base, kind: "FINALIST_LOST", severity: e.eliminatedIn === "HARD_FILTER" ? "CRITICAL" : "WARNING", stateful: false,
        key: `FINALIST_LOST:${e.candidateId}`,
        title: `${e.name} deja de ser finalista (${round})`,
        body: `Ranking ${p.rank} → ${e.rank}. ${reason} Colchón de precio ${pct(p.breakingPoints.maxPriceDrop)} → ${pct(bp.maxPriceDrop)}; `
          + `robustez ${pct(p.robustness)} → ${pct(e.robustness)}.`,
        data: { ...link, eliminatedIn: e.eliminatedIn, reason, rankFrom: p.rank, rankTo: e.rank,
          cushionFrom: p.breakingPoints.maxPriceDrop, cushionTo: bp.maxPriceDrop, robustnessFrom: p.robustness, robustnessTo: e.robustness } });
      // the finalist alert already tells the whole story: no separate erosion/scenario alerts for it
    } else if (p) {
      if (!p.finalist && e.finalist) {
        out.push({ ...base, kind: "NEW_FINALIST", severity: "INFO", stateful: false, key: `NEW_FINALIST:${e.candidateId}`,
          title: `${e.name} pasa a finalista (puesto ${e.rank})`,
          body: `Supera las 4 rondas: robustez ${pct(e.robustness)}, colchón de precio ${pct(bp.maxPriceDrop)} y de coste ${pct(bp.maxCostIncrease)}.`,
          data: { ...link, rankFrom: p.rank, rankTo: e.rank } });
      }
      const priceDrop = p.breakingPoints.maxPriceDrop - bp.maxPriceDrop;
      const costDrop = p.breakingPoints.maxCostIncrease - bp.maxCostIncrease;
      if (p.breakingPoints.maxPriceDrop > 0 && (priceDrop >= w.priceCushionDropPts || costDrop >= w.costCushionDropPts)) {
        out.push({ ...base, kind: "CUSHION_ERODED", severity: "WARNING", stateful: false, key: `CUSHION_ERODED:${e.candidateId}`,
          title: `${e.name}: el colchón se estrecha ${pts(Math.max(priceDrop, 0))} en precio`,
          body: `Caída de precio soportable ${pct(p.breakingPoints.maxPriceDrop)} → ${pct(bp.maxPriceDrop)}; subida de coste soportable `
            + `${pct(p.breakingPoints.maxCostIncrease)} → ${pct(bp.maxCostIncrease)}.`
            + (bp.minViablePrice !== null ? ` Precio mínimo viable: ${money(bp.minViablePrice, e.currency)}.` : ""),
          data: { ...link, priceCushionFrom: p.breakingPoints.maxPriceDrop, priceCushionTo: bp.maxPriceDrop,
            costCushionFrom: p.breakingPoints.maxCostIncrease, costCushionTo: bp.maxCostIncrease, minViablePrice: bp.minViablePrice } });
      }
      const held = new Set(p.scenarios.filter((s) => s.passesEconomics).map((s) => s.id));
      const broken = e.scenarios.filter((s) => held.has(s.id) && !s.passesEconomics);
      if (broken.length) {
        out.push({ ...base, kind: "SCENARIO_BROKEN", severity: "WARNING", stateful: false, key: `SCENARIO_BROKEN:${e.candidateId}`,
          title: `${e.name} ya no aguanta: ${broken.map((s) => s.label).join(", ")}`,
          body: `Escenarios que la ronda anterior aguantaba y esta no: ${broken.map((s) => `${s.label} (margen ${pct(s.netMargin)}, ROI ${pct(s.roi)})`).join(" · ")}. `
            + `Robustez ${pct(p.robustness)} → ${pct(e.robustness)}.`,
          data: { ...link, scenarios: broken.map((s) => s.id), robustnessFrom: p.robustness, robustnessTo: e.robustness } });
      }
    }

    // state: still clears the knockout floors, but a small price cut would break them
    if (e.survivedRounds >= 1 && !bp.maxPriceDropCapped && bp.maxPriceDrop < pp.rounds.minPriceDropCushion) {
      out.push({ ...base, kind: "CUSHION_THIN", severity: "WARNING", stateful: true, key: `CUSHION_THIN:${e.candidateId}`,
        title: `${e.name}: a una bajada del ${pct(bp.maxPriceDrop)} de romper margen o ROI`,
        body: `El colchón de precio está por debajo del mínimo de la política (${pct(pp.rounds.minPriceDropCushion)}).`
          + (bp.minViablePrice !== null ? ` Por debajo de ${money(bp.minViablePrice, e.currency)} cae el margen o el ROI.` : "")
          + " Revisar coste, flete o posicionamiento antes de comprometer stock.",
        data: { ...link, maxPriceDrop: bp.maxPriceDrop, floor: pp.rounds.minPriceDropCushion, minViablePrice: bp.minViablePrice } });
    }
  }
  return out;
}

