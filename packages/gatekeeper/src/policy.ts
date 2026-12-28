import type { Curve } from "./math/interpolate.js";
import type { MetricId } from "./types.js";

/**
 * Evolvix Global risk policy for the 12-Point Gatekeeper.
 *
 * Every threshold, weight and curve lives here, versioned. Changing any value MUST bump
 * `version` so stored evaluations remain reproducible (the version is persisted with each
 * GatekeeperEvaluation). Curves: [x, subScore] breakpoints, linear in between, flat outside.
 */
export interface GatekeeperPolicy {
  version: string;
  weights: Record<MetricId, number>;
  verdict: { passMinScore: number; reviewMinScore: number };
  demand: {
    monthlyUnits: Curve;
    /** bsr90 / bsr365 — < 1 means rank is improving. */
    bsrTrendRatio: Curve;
    tiktokGrowth: Curve;
    mix: { units: number; bsrTrend: number; tiktok: number };
  };
  competition: {
    reviewThreshold: number;
    sellersOver: Curve;
    top3Share: Curve;
    brandShare: Curve;
    amazonRetailMultiplier: number;
    mix: { sellers: number; top3: number; brands: number };
  };
  unitEconomics: {
    minNetMargin: number;
    minRoi: number;
    netMargin: Curve;
    roi: Curve;
    mix: { margin: number; roi: number };
  };
  seasonality: {
    cv: Curve;
    peakShare: Curve;
    spikePeakShare: number;
    mix: { cv: number; peak: number };
  };
  virality: {
    engagement: Curve;
    demoability: Curve;
    /** Margin left after paying `targetAffiliateRate` on every order. */
    targetAffiliateRate: number;
    affiliateHeadroom: Curve;
    mix: { engagement: number; demo: number; headroom: number };
  };
  logistics: {
    tierScore: Record<"SMALL_STANDARD" | "LARGE_STANDARD" | "LARGE_BULKY" | "EXTRA_LARGE", number>;
    /** Large standard heavier than this is down-weighted. */
    heavyLargeStandardLb: number;
    heavyLargeStandardScore: number;
    fragilePenalty: number;
    liquidPenalty: number;
    batteryPenalty: number;
    lithiumPenalty: number;
    hazmatChemicalPenalty: number;
    aerosolPenalty: number;
    allowOversize: boolean;
  };
  legal: {
    patentScore: Record<"NONE" | "LOW" | "MEDIUM" | "HIGH", number>;
    trademarkConflictMultiplier: number;
    gatedPenalty: number;
    /** Count of non-baseline certifications in the heaviest target region. */
    burden: Curve;
    baselineCodes: readonly string[];
    mix: { ip: number; burden: number };
  };
  differentiation: {
    /** Fix must cost ≤ this fraction of unit COGS to count as viable. */
    maxFixCostShareOfCogs: number;
    solvableCoverage: Curve;
    competitorAvgRating: Curve;
    mix: { coverage: number; rating: number };
  };
  acquisition: {
    acosHeadroom: Curve;
    topKeywordsVolume: Curve;
    topKeywords: number;
    mix: { headroom: number; volume: number };
  };
  priceElasticity: {
    dispersionCv: Curve;
    premiumHeadroom: Curve;
    mix: { dispersion: number; premium: number };
  };
  crossMarket: {
    minNetMargin: number;
    minRoi: number;
    viableShare: Curve;
  };
  leadTime: {
    /** Fulfilment-centre receiving buffer added to transit. */
    receivingDays: number;
    totalDays: Curve;
    idealMaxDays: number;
    knockoutDays: number;
    /** Service level z-score for safety stock (1.65 ≈ 95 %). */
    serviceLevelZ: number;
  };
}

export const DEFAULT_POLICY: GatekeeperPolicy = {
  version: "evolvix-2026.12",
  weights: {
    M01_DEMAND: 12,
    M02_COMPETITION: 10,
    M03_UNIT_ECONOMICS: 15,
    M04_SEASONALITY: 7,
    M05_VIRALITY: 7,
    M06_LOGISTICS: 7,
    M07_LEGAL_COMPLIANCE: 10,
    M08_DIFFERENTIATION: 7,
    M09_ACQUISITION_COST: 8,
    M10_PRICE_ELASTICITY: 5,
    M11_CROSS_MARKET: 6,
    M12_LEAD_TIME: 6,
  },
  verdict: { passMinScore: 70, reviewMinScore: 55 },
  demand: {
    monthlyUnits: [[100, 0], [300, 0.6], [600, 0.9], [1000, 1]],
    bsrTrendRatio: [[0.7, 1], [1.0, 0.6], [1.5, 0]],
    tiktokGrowth: [[-0.2, 0], [0, 0.5], [0.5, 1]],
    mix: { units: 0.6, bsrTrend: 0.25, tiktok: 0.15 },
  },
  competition: {
    reviewThreshold: 100,
    sellersOver: [[0, 1], [3, 0.8], [6, 0.4], [10, 0]],
    top3Share: [[0.3, 1], [0.5, 0.6], [0.7, 0.2], [0.85, 0]],
    brandShare: [[0, 1], [0.5, 0.4], [0.8, 0]],
    amazonRetailMultiplier: 0.5,
    mix: { sellers: 0.45, top3: 0.35, brands: 0.2 },
  },
  unitEconomics: {
    minNetMargin: 0.3,
    minRoi: 1.0,
    netMargin: [[0.3, 0.5], [0.4, 0.85], [0.5, 1]],
    roi: [[1.0, 0.5], [1.5, 0.85], [2.0, 1]],
    mix: { margin: 0.6, roi: 0.4 },
  },
  seasonality: {
    cv: [[0.15, 1], [0.35, 0.6], [0.6, 0.2], [0.8, 0]],
    peakShare: [[0.12, 1], [0.2, 0.5], [0.3, 0]],
    spikePeakShare: 0.3,
    mix: { cv: 0.6, peak: 0.4 },
  },
  virality: {
    engagement: [[0.02, 0], [0.05, 0.6], [0.1, 1]],
    demoability: [[1, 0], [3, 0.5], [5, 1]],
    targetAffiliateRate: 0.2,
    affiliateHeadroom: [[0.05, 0], [0.15, 0.6], [0.25, 1]],
    mix: { engagement: 0.4, demo: 0.35, headroom: 0.25 },
  },
  logistics: {
    tierScore: { SMALL_STANDARD: 1, LARGE_STANDARD: 0.85, LARGE_BULKY: 0.25, EXTRA_LARGE: 0 },
    heavyLargeStandardLb: 3,
    heavyLargeStandardScore: 0.6,
    fragilePenalty: 0.25,
    liquidPenalty: 0.15,
    batteryPenalty: 0.1,
    lithiumPenalty: 0.25,
    hazmatChemicalPenalty: 0.2,
    aerosolPenalty: 0.3,
    allowOversize: false,
  },
  legal: {
    patentScore: { NONE: 1, LOW: 0.8, MEDIUM: 0.35, HIGH: 0 },
    trademarkConflictMultiplier: 0.3,
    gatedPenalty: 0.15,
    burden: [[0, 1], [2, 0.75], [4, 0.45], [6, 0.2], [8, 0]],
    baselineCodes: ["EU_GPSR", "EU_EPR_PACKAGING", "UK_GPSR"],
    mix: { ip: 0.6, burden: 0.4 },
  },
  differentiation: {
    maxFixCostShareOfCogs: 0.15,
    solvableCoverage: [[0.1, 0], [0.3, 0.6], [0.5, 1]],
    competitorAvgRating: [[4.0, 1], [4.3, 0.5], [4.6, 0]],
    mix: { coverage: 0.7, rating: 0.3 },
  },
  acquisition: {
    acosHeadroom: [[0, 0], [0.1, 0.6], [0.2, 1]],
    topKeywordsVolume: [[5_000, 0], [20_000, 0.6], [50_000, 1]],
    topKeywords: 5,
    mix: { headroom: 0.7, volume: 0.3 },
  },
  priceElasticity: {
    dispersionCv: [[0.05, 0], [0.15, 0.6], [0.3, 1]],
    premiumHeadroom: [[0, 0], [0.15, 0.6], [0.3, 1]],
    mix: { dispersion: 0.5, premium: 0.5 },
  },
  crossMarket: {
    minNetMargin: 0.2,
    minRoi: 0.6,
    viableShare: [[0, 0], [0.5, 0.6], [1, 1]],
  },
  leadTime: {
    receivingDays: 7,
    totalDays: [[35, 1], [50, 0.6], [70, 0.2], [90, 0]],
    idealMaxDays: 35,
    knockoutDays: 120,
    serviceLevelZ: 1.65,
  },
};

/** Sanity checks on a policy (weights sum to 100, mixes sum to 1). */
export function assertValidPolicy(p: GatekeeperPolicy): void {
  const total = Object.values(p.weights).reduce((a, b) => a + b, 0);
  if (Math.abs(total - 100) > 1e-9) throw new Error(`policy ${p.version}: weights sum to ${total}, expected 100`);
  const mixes: Array<[string, Record<string, number>]> = [
    ["demand", p.demand.mix], ["competition", p.competition.mix], ["unitEconomics", p.unitEconomics.mix],
    ["seasonality", p.seasonality.mix], ["virality", p.virality.mix], ["legal", p.legal.mix],
    ["differentiation", p.differentiation.mix], ["acquisition", p.acquisition.mix],
    ["priceElasticity", p.priceElasticity.mix],
  ];
  for (const [name, mix] of mixes) {
    const s = Object.values(mix).reduce((a, b) => a + b, 0);
    if (Math.abs(s - 1) > 1e-9) throw new Error(`policy ${p.version}: ${name}.mix sums to ${s}, expected 1`);
  }
}
