/**
 * Calibration policy (F10·E2): how real launch results are judged and how far one calibration may move the
 * Gatekeeper policy. Versioned like every other policy: changing a value MUST bump `version` (stored with
 * every CalibrationRun). Nothing here is applied automatically — the engine only *proposes* a new
 * Gatekeeper policy version and the CEO decides.
 */
export type OutcomeClass = "WINNER" | "MARGINAL" | "LOSER";

export interface CalibrationPolicy {
  version: string;
  /** A launch counts only after this many days of sales (earlier numbers are launch noise). */
  minObservedDays: number;
  /** Days per month used to turn the observed window into monthly units. */
  daysPerMonth: number;
  outcome: {
    /** WINNER needs all three. */
    winner: { minMonthlyUnits: number; minMarginAfterAds: number; minRating: number };
    /** LOSER if any (or the product was discontinued). Everything else is MARGINAL. */
    loser: { maxMonthlyUnits: number; maxMarginAfterAds: number };
  };
  sample: {
    /** Below this many mature launches the engine reports but proposes nothing. */
    minLaunches: number;
    /** Minimum winners and losers (a metric's discrimination needs both). */
    minPerClass: number;
  };
  /** Shrinkage λ = n / (n + priorLaunches): with few launches the proposal stays close to the current policy. */
  priorLaunches: number;
  /** AUC thresholds, and the minimum gap between the winners' and the losers' mean sub-score (below it, ties and noise: NEUTRAL). */
  discrimination: { informative: number; inverse: number; minMeanGap: number };
  weights: {
    /** factor = 1 + sensitivity · λ · 2 · (AUC − 0.5), clamped to ±maxRelativeChange. */
    sensitivity: number;
    maxRelativeChange: number;
    /** |AUC − 0.5| below this → weight unchanged (not distinguishable from chance). */
    neutralBand: number;
    minWeight: number;
    /** Weights are rounded to this step (largest remainder, they always sum to 100). */
    step: number;
  };
  knockouts: {
    /** Mean forecast error (actual − predicted) beyond which the forecast counts as optimistic. */
    marginBiasTolerance: number;
    roiBiasTolerance: number;
    maxMarginShift: number;
    maxRoiShift: number;
    marginStep: number;
    roiStep: number;
    /** Never raise a floor above the predicted margin/ROI of a launch that turned out a WINNER. */
    protectWinners: boolean;
  };
  verdict: {
    /** Pass thresholds searched (Youden's J over winners vs the rest). */
    searchMin: number;
    searchMax: number;
    maxShift: number;
    /** The pass threshold stays at least this far above the review threshold. */
    minGapToReview: number;
  };
  /** Input-side recommendations (not policy): relative deviation that is worth telling the CEO about. */
  recommendations: { priceGap: number; returnRateGap: number; landedGap: number; acosGap: number };
  /**
   * Out-of-sample check (2026.12.1): k-fold cross-validation. Each fold is calibrated without its launches and
   * scored on them; the held-out verdicts of all folds are compared with the current policy on the same launches.
   */
  crossValidation: { folds: number; minFoldsWithProposal: number };
}

export const CALIBRATION_POLICY: CalibrationPolicy = {
  version: "evolvix-calibration-2026.12.1",
  minObservedDays: 60,
  daysPerMonth: 30.4375,
  outcome: {
    winner: { minMonthlyUnits: 150, minMarginAfterAds: 0.15, minRating: 4.0 },
    loser: { maxMonthlyUnits: 50, maxMarginAfterAds: 0.05 },
  },
  sample: { minLaunches: 12, minPerClass: 3 },
  priorLaunches: 30,
  discrimination: { informative: 0.6, inverse: 0.4, minMeanGap: 0.05 },
  weights: { sensitivity: 1, maxRelativeChange: 0.3, neutralBand: 0.1, minWeight: 2, step: 0.5 },
  knockouts: {
    marginBiasTolerance: 0.02, roiBiasTolerance: 0.15,
    maxMarginShift: 0.05, maxRoiShift: 0.3,
    marginStep: 0.005, roiStep: 0.05,
    protectWinners: true,
  },
  verdict: { searchMin: 55, searchMax: 85, maxShift: 5, minGapToReview: 5 },
  recommendations: { priceGap: 0.05, returnRateGap: 0.02, landedGap: 0.05, acosGap: 0.05 },
  crossValidation: { folds: 5, minFoldsWithProposal: 3 },
};

export const OUTCOME_LABEL: Record<OutcomeClass, string> = { WINNER: "Ganador", MARGINAL: "Marginal", LOSER: "Perdedor" };
