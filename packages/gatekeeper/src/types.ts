import type { Dimensions } from "./finance/units.js";

// ─── Markets ──────────────────────────────────────────────────────────────────
export const MARKETPLACES = [
  "AMAZON_US", "AMAZON_UK", "AMAZON_DE", "AMAZON_FR", "AMAZON_IT", "AMAZON_ES",
  // Portugal has no Amazon store of its own: Portuguese buyers order on amazon.es (Amazon.es fees, Portuguese VAT).
  "AMAZON_PT",
  "TIKTOK_US", "TIKTOK_UK", "TIKTOK_DE", "TIKTOK_FR", "TIKTOK_IT", "TIKTOK_ES",
  "WALMART_US",
] as const;
export type MarketplaceId = (typeof MARKETPLACES)[number];
export type Region = "US" | "EU" | "UK";
export type Channel = "AMAZON" | "TIKTOK" | "WALMART";
export type Currency = "USD" | "EUR" | "GBP" | "CNY";

/** Exchange rates expressed as units of currency per 1 USD (USD must be 1). */
export type FxRates = Record<Currency, number>;

// ─── Product & sourcing ───────────────────────────────────────────────────────
export interface ProductAttributes {
  fragile: boolean;
  containsBattery: boolean;
  /** Lithium cells → dangerous goods (UN38.3, hazmat review). */
  lithiumBattery: boolean;
  containsLiquid: boolean;
  aerosol: boolean;
  containsChemicals: boolean;
  isElectrical: boolean;
  /** Intentional radio emitter (Bluetooth, Wi-Fi…). */
  isWireless: boolean;
  /** Designed primarily for children ≤ 12 (US) / < 14 (EU toys). */
  isChildrenProduct: boolean;
  isToy: boolean;
  foodContact: boolean;
  isCosmetic: boolean;
  isDietarySupplement: boolean;
  isMedicalDevice: boolean;
  isTextile: boolean;
}

export interface ProductSpec {
  name: string;
  category: string;
  /** Packaged single-unit dimensions & weight (metric). */
  dimensions: Dimensions;
  attributes: ProductAttributes;
}

export type Incoterm = "EXW" | "FOB" | "DDP";
export type FreightMode = "SEA_LCL" | "SEA_FCL" | "AIR" | "EXPRESS";

export interface FreightQuote {
  mode: FreightMode;
  /** Sea: cost per chargeable CBM (W/M rule: 1 CBM ≙ 1000 kg). In `currency`. */
  ratePerCbm?: number;
  /** Air/express: cost per chargeable kg. In `currency`. */
  ratePerKg?: number;
  currency: Currency;
  /** Port-to-warehouse transit, including customs clearance and marketplace receiving. */
  transitDays: number;
  /** Fixed per-shipment costs (brokerage, ISF, handling, drayage). In `currency`. */
  fixedCostPerShipment: number;
  /** Cargo insurance as fraction of (goods + freight). Typical 0.003–0.005. */
  insuranceRate: number;
}

export interface SourcingInput {
  unitCost: number;
  currency: Currency;
  incoterm: Incoterm;
  originCountry: string;
  moq: number;
  /** Units per inbound shipment (used to amortise fixed costs and MPF min/max). */
  unitsPerShipment: number;
  manufacturingDays: number;
  /** Required unless incoterm = DDP. */
  freight?: FreightQuote;
  /** DDP only: days from supplier to warehouse. */
  ddpTransitDays?: number;
  /** Labelling, poly-bagging, inspection, per unit, in `currency`. */
  prepCostPerUnit: number;
}

// ─── Per-marketplace economics ────────────────────────────────────────────────
export interface MarketEconomicsInput {
  marketplace: MarketplaceId;
  /** Consumer price in local currency. EU/UK prices INCLUDE VAT. */
  sellingPrice: number;
  /** Import duty rate on customs value (HTS / TARIC). */
  dutyRate: number;
  /** Extra ad-valorem tariffs (e.g. US Section 301 / reciprocal, EU anti-dumping). */
  additionalTariffRate: number;
  /** Expected share of orders returned. */
  returnRate: number;
  /** Share of returns that cannot be resold. */
  unsellableReturnShare: number;
  /** Average months a unit sits in the fulfilment network before sale. */
  avgMonthsInStorage: number;
  // Optional overrides — a real value (SP-API Fees, rate card) always beats the schedule.
  referralRate?: number;
  /** Per-unit fulfilment fee (FBA / WFS / FBT / 3PL) in local currency. */
  fulfillmentFee?: number;
  vatRate?: number;
  storageCostPerUnitMonth?: number;
  /** Inbound placement / transport-to-FC fee per unit in local currency. */
  inboundFeePerUnit?: number;
  /** Return processing fee charged per returned unit. */
  returnProcessingFee?: number;
  /** TikTok creator commission paid on affiliate-driven orders. */
  affiliateCommissionRate?: number;
  /** Share of orders that come through affiliates (TikTok). */
  affiliateOrderShare?: number;
  /** Where the fee overrides come from (e.g. "SP-API getMyFeesEstimate 2026-12-06"). Audit only. */
  feeSource?: FeeProvenance;
}

export interface FeeProvenance {
  referral?: string;
  fulfillment?: string;
}

// ─── Market intelligence signals (primary marketplace) ───────────────────────
export interface Competitor {
  asin?: string;
  price: number;
  reviews: number;
  rating: number;
  monthlyRevenue: number;
  isAmazonRetail: boolean;
  isEstablishedBrand: boolean;
}

export interface KeywordSignal {
  keyword: string;
  searchVolume: number;
  /** Suggested bid / CPC in local currency. */
  cpc: number;
}

export interface MarketSignals {
  /** Average units sold per month by a typical top-10 seller over the last 90 days. */
  monthlyUnits: number;
  bsr90dAvg: number;
  bsr365dAvg: number;
  /** Niche unit sales for the last 12 months, oldest first. */
  monthlySales12m: number[];
  /** TikTok Creative Center trend growth over 30 days (0.25 = +25 %). */
  tiktokTrendGrowth30d?: number;
  /** First-page competitors (Xray). */
  competitors: Competitor[];
  keywords: KeywordSignal[];
  /** Expected PPC conversion rate (orders / clicks). */
  ppcConversionRate: number;
}

export interface SocialSignals {
  /** (likes + comments + shares) / views across related videos. */
  avgEngagementRate: number;
  /** Analyst/agent rating 1–5: can the product's value be shown in 3 seconds? */
  demoability3s: 1 | 2 | 3 | 4 | 5;
}

export interface DefectCluster {
  theme: string;
  /** Share of 1–3★ reviews mentioning this defect. */
  shareOfNegativeReviews: number;
  solvable: boolean;
  /** Incremental unit cost to fix, in sourcing currency. */
  fixCostPerUnit: number;
}

export interface ReviewSignals {
  defectClusters: DefectCluster[];
}

export type RiskLevel = "NONE" | "LOW" | "MEDIUM" | "HIGH";
export type CertificationStatus = "OBTAINED" | "FEASIBLE" | "NOT_FEASIBLE";

export interface LegalSignals {
  patentRisk: RiskLevel;
  trademarkConflict: boolean;
  /** Category requires marketplace approval (ungating). */
  gatedCategory: boolean;
  /** Status per requirement code (see compliance/rules.ts). Unknown codes default to FEASIBLE. */
  certificationStatus?: Partial<Record<string, CertificationStatus>>;
}

export interface CandidateInput {
  id: string;
  product: ProductSpec;
  sourcing: SourcingInput;
  primaryMarketplace: MarketplaceId;
  markets: MarketEconomicsInput[];
  signals: MarketSignals;
  social?: SocialSignals;
  reviews?: ReviewSignals;
  legal: LegalSignals;
  fx: FxRates;
}

// ─── Outputs ──────────────────────────────────────────────────────────────────
export type MetricId =
  | "M01_DEMAND" | "M02_COMPETITION" | "M03_UNIT_ECONOMICS" | "M04_SEASONALITY"
  | "M05_VIRALITY" | "M06_LOGISTICS" | "M07_LEGAL_COMPLIANCE" | "M08_DIFFERENTIATION"
  | "M09_ACQUISITION_COST" | "M10_PRICE_ELASTICITY" | "M11_CROSS_MARKET" | "M12_LEAD_TIME";

export interface Knockout {
  metric: MetricId;
  code: string;
  message: string;
}

export interface Flag {
  metric: MetricId;
  code: string;
  severity: "INFO" | "WARN";
  message: string;
}

export interface MetricResult {
  id: MetricId;
  label: string;
  weight: number;
  /** Normalised score in [0, 1]. */
  score: number;
  /** weight × score. */
  points: number;
  /** Whether all required inputs were present. */
  dataComplete: boolean;
  /** Named sub-scores in [0, 1] — audit trail. */
  components: Record<string, number>;
  /** Raw derived values used for the score. */
  observed: Record<string, number | string | boolean | null>;
  knockouts: Knockout[];
  flags: Flag[];
  explanation: string;
}

export type Verdict = "PASS" | "REVIEW" | "REJECT";

export interface GatekeeperResult {
  candidateId: string;
  policyVersion: string;
  inputHash: string;
  evaluatedAt: string;
  totalScore: number;
  verdict: Verdict;
  verdictReasons: string[];
  metrics: MetricResult[];
  knockouts: Knockout[];
  flags: Flag[];
  unitEconomics: Record<string, import("./finance/unit-economics.js").UnitEconomics>;
  compliance: import("./compliance/rules.js").ComplianceRequirement[];
}
