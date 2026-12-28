/**
 * Portfolio policy (bulk analysis in rounds). Versioned like the Gatekeeper policy: changing a
 * scenario, a round threshold or a ranking weight MUST bump `version` (it is stored with every run).
 *
 * Scenarios are deterministic shocks applied to the candidate input before running the real
 * 12-Point Gatekeeper — nothing is sampled. Rounds are a funnel: a candidate that fails a round
 * stops there, with the reason, and is still ranked so the CEO sees how close it came.
 */
export type ScenarioId = "PRICE_WAR" | "COST_UP" | "FREIGHT_SPIKE" | "TARIFF_UP" | "USD_STRONG" | "RETURNS_UP" | "SEVERE";

export interface ScenarioSpec {
  id: ScenarioId;
  label: string;
  /** Multiplier on every selling price (0.9 = −10 %). */
  priceFactor?: number;
  /** Multiplier on the supplier unit cost. */
  unitCostFactor?: number;
  /** Multiplier on freight rates (per CBM / per kg); fixed per-shipment costs use `freightFixedFactor`. */
  freightFactor?: number;
  freightFixedFactor?: number;
  /** Added to `additionalTariffRate` on marketplaces of these regions. */
  tariffAdd?: { rate: number; regions: Array<"US" | "EU" | "UK"> };
  /** Multiplier on EUR/GBP per USD (1.08 = the dollar 8 % stronger). */
  usdStrength?: number;
  /** Multiplier on the expected return rate (capped at 1). */
  returnRateFactor?: number;
}

export type RoundId = "HARD_FILTER" | "QUALITY" | "STRESS" | "CUSHION";

export interface PortfolioPolicy {
  version: string;
  scenarios: ScenarioSpec[];
  rounds: {
    /** R2: minimum base score (defaults to the Gatekeeper's review threshold). */
    minBaseScore: number;
    /** R3: share of stress scenarios in which the primary marketplace keeps margin and ROI above the knockouts. */
    minRobustness: number;
    /** R4: the price can fall at least this much / the unit cost rise at least this much before a knockout. */
    minPriceDropCushion: number;
    minCostIncreaseCushion: number;
  };
  ranking: {
    /** portfolioScore = Σ weight × component, every component in [0, 1]. */
    weights: { score: number; robustness: number; priceCushion: number; crossMarket: number };
    /** Price cushion that earns the full component (0.25 = can absorb a 25 % price cut). */
    fullPriceCushion: number;
  };
  breakingPoint: {
    /** Search ranges and bisection iterations (deterministic). */
    maxPriceDrop: number;
    maxCostIncrease: number;
    maxPriceRise: number;
    iterations: number;
  };
  /** Hard cap per run (the web runs it inline without Redis). */
  maxCandidates: number;
}

export const PORTFOLIO_POLICY: PortfolioPolicy = {
  version: "evolvix-portfolio-2026.12",
  scenarios: [
    { id: "PRICE_WAR", label: "Guerra de precios (−10 %)", priceFactor: 0.9 },
    { id: "COST_UP", label: "Fábrica +15 %", unitCostFactor: 1.15 },
    { id: "FREIGHT_SPIKE", label: "Flete ×2", freightFactor: 2, freightFixedFactor: 1.5 },
    { id: "TARIFF_UP", label: "Arancel US +10 pp", tariffAdd: { rate: 0.1, regions: ["US"] } },
    { id: "USD_STRONG", label: "Dólar +8 % frente a EUR/GBP", usdStrength: 1.08 },
    { id: "RETURNS_UP", label: "Devoluciones ×1,5", returnRateFactor: 1.5 },
    { id: "SEVERE", label: "Combinado severo (−10 % precio, +15 % fábrica, flete ×2)", priceFactor: 0.9, unitCostFactor: 1.15, freightFactor: 2, freightFixedFactor: 1.5 },
  ],
  rounds: { minBaseScore: 55, minRobustness: 0.6, minPriceDropCushion: 0.08, minCostIncreaseCushion: 0.15 },
  ranking: { weights: { score: 0.55, robustness: 0.25, priceCushion: 0.12, crossMarket: 0.08 }, fullPriceCushion: 0.25 },
  breakingPoint: { maxPriceDrop: 0.9, maxCostIncrease: 5, maxPriceRise: 3, iterations: 32 },
  maxCandidates: 2000,
};

export const ROUND_LABEL: Record<RoundId, string> = {
  HARD_FILTER: "Ronda 1 · Filtro duro (knockouts del Gatekeeper)",
  QUALITY: "Ronda 2 · Calidad (puntuación base)",
  STRESS: "Ronda 3 · Estrés (escenarios adversos)",
  CUSHION: "Ronda 4 · Colchón (puntos de ruptura)",
};

export function assertValidPortfolioPolicy(p: PortfolioPolicy): void {
  const w = p.ranking.weights;
  const s = w.score + w.robustness + w.priceCushion + w.crossMarket;
  if (Math.abs(s - 1) > 1e-9) throw new Error(`portfolio policy ${p.version}: ranking weights sum to ${s}, expected 1`);
  if (!p.scenarios.length) throw new Error(`portfolio policy ${p.version}: no scenarios`);
  if (new Set(p.scenarios.map((x) => x.id)).size !== p.scenarios.length) throw new Error(`portfolio policy ${p.version}: duplicate scenario`);
}
