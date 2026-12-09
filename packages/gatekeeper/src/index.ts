export * from "./types.js";
export { evaluateCandidate, parseCandidate, decideVerdict, GatekeeperInputError, type EvaluateOptions } from "./engine.js";
export { DEFAULT_POLICY, assertValidPolicy, type GatekeeperPolicy } from "./policy.js";
export { candidateSchema } from "./schema.js";
export { computeUnitEconomics, type UnitEconomics } from "./finance/unit-economics.js";
export { computeLandedCost, freightPerUnit, type LandedCost } from "./finance/landed-cost.js";
export { classifyAmazonUsSizeTier, estimateAmazonUsFbaFee, type SizeTier } from "./finance/fee-schedules/amazon-us-fba.js";
export { MARKETPLACE_PROFILES, US_CUSTOMS } from "./finance/fee-schedules/marketplaces.js";
export { convert } from "./finance/fx.js";
export { COMPLIANCE_RULES, deriveComplianceRequirements, type ComplianceRequirement } from "./compliance/rules.js";
export { METRICS } from "./metrics/index.js";
export { piecewise, weightedMean, type Curve, type Breakpoint } from "./math/interpolate.js";
export { sha256, canonicalJson } from "./math/hash.js";
export * as stats from "./math/stats.js";
export type { Dimensions } from "./finance/units.js";
export * from "./sandbox/candidates.js";
export {
  WALMART_US_REFERRAL, TIKTOK_SHOP_REFERRAL, WALMART_WFS, referralCategory, referralFeeFor, estimateWfsFee,
  type ReferralRateCard, type ReferralCategory, type ReferralTier, type WfsRateCard, type WfsFee,
} from "./finance/fee-schedules/rate-cards.js";
export { FEE_SCHEDULE_AS_OF } from "./finance/fee-schedules/marketplaces.js";
export { AMAZON_US_FBA_AS_OF } from "./finance/fee-schedules/amazon-us-fba.js";
export { evaluatePortfolio, comparePortfolios, applyScenario, breakingPoints, type PortfolioResult, type PortfolioEntry, type PortfolioOptions, type PortfolioDelta, type ScenarioOutcome, type BreakingPoints, type InvalidCandidate, type RoundOutcome } from "./portfolio/engine.js";
export { PORTFOLIO_POLICY, ROUND_LABEL, assertValidPortfolioPolicy, type PortfolioPolicy, type ScenarioSpec, type ScenarioId, type RoundId } from "./portfolio/policy.js";
export { calibratePolicy, shadowEvaluate, classifyOutcome, normaliseWeights, auc, launchOutcomeSchema, type LaunchOutcome, type LaunchRecord, type CalibrationOptions, type CalibrationResult, type CalibrationProposal, type LaunchAnalysis, type MetricCalibration, type MetricSignal, type PolicyChange, type BacktestStats, type ForecastError, type OutOfSampleCheck } from "./calibration/engine.js";
export { CALIBRATION_POLICY, OUTCOME_LABEL, type CalibrationPolicy, type OutcomeClass } from "./calibration/policy.js";
