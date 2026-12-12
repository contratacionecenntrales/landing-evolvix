import { z } from "zod";
import type { AdAngle, FunnelType, HookType, IntelMarket } from "./policy.js";

export type ConnectorMode = "LIVE" | "SANDBOX";
/** Where an item came from — drives its reliability weight in the Manager. */
export type DataSource = "SP_API" | "WALMART_API" | "META_GRAPH" | "APIFY" | "BRIGHTDATA" | "HELIUM10" | "EBAY_API" | "ETSY_API";

// ─── Normalised items (what the scouts work on, whatever the provider) ───────
export interface ViralVideo {
  id: string;
  caption: string;
  /** Transcript / on-screen text of the first 3 seconds. */
  hookText: string;
  views: number;
  likes: number;
  comments: number;
  shares: number;
  durationSec: number;
}

export interface TikTokProduct {
  id: string;
  market: IntelMarket;
  title: string;
  price: number;
  currency: string;
  imageUrl?: string;
  url?: string;
  shopName?: string;
  category?: string;
  /** Units sold per day, oldest first (14 days when the source has them). */
  dailySales: number[];
  sales7d: number;
  salesPrev7d: number;
  commissionRate: number | null;
  creators: number;
  videos: number;
  engagementRate: number | null;
  topVideos: ViralVideo[];
  source: DataSource;
}

export interface MetaAd {
  id: string;
  pageId: string;
  pageName: string;
  countries: string[];
  body: string;
  title: string;
  /** Display link / caption (usually the landing domain). */
  caption: string;
  description: string;
  linkUrl?: string;
  startDate: string;
  stopDate: string | null;
  platforms: string[];
  snapshotUrl?: string;
  imageUrl?: string;
  euReach?: number;
  source: DataSource;
}

export interface FactoryOffer {
  id: string;
  platform: "ALIBABA" | "1688";
  title: string;
  url?: string;
  imageUrl?: string;
  supplierName: string;
  supplierYears: number;
  verified: boolean;
  tradeAssurance: boolean;
  rating: number | null;
  currency: "USD" | "CNY";
  incoterm: "FOB" | "EXW";
  priceTiers: Array<{ minQty: number; price: number }>;
  moq: number;
  productionDays: number | null;
  oem: boolean;
  odm: boolean;
  privateLabel: boolean;
  newArrival: boolean;
  /** B2B demand signal: orders or inquiries over the last 30 days. */
  orders30d: number | null;
  packageCm?: { lengthCm: number; widthCm: number; heightCm: number };
  packageKg?: number;
  originCountry: string;
  source: DataSource;
}

export type PresenceMarketplace =
  | "AMAZON_US" | "AMAZON_UK" | "AMAZON_DE" | "AMAZON_FR" | "AMAZON_IT" | "AMAZON_ES"
  | "WALMART_US" | "TEMU_US" | "ALIEXPRESS_US" | "TIKTOK_US" | "EBAY_US" | "ETSY_US";

export interface PresenceListing {
  id: string;
  marketplace: PresenceMarketplace;
  title: string;
  currency: string;
  price?: number;
  bsr?: number;
  bsrCategory?: string;
  offers?: number;
  reviews?: number;
  rating?: number;
  dailySales?: number;
  amazonRetail?: boolean;
  imageUrl?: string;
  url?: string;
  /** SP-API fees at the observed price (Amazon only). */
  fees?: { referralFee: number; fulfillmentFee: number | null; source: string };
  /** Etsy: shoppers who saved the listing (its demand signal; Etsy publishes no sales per listing). */
  favorites?: number;
  /** Shipping cost to the buyer (eBay), in `currency`; 0 = free shipping. */
  shipping?: number;
  /** ISO country the item ships from (eBay `itemLocation`). */
  shipsFrom?: string;
  /** Seller feedback in [0,1] (eBay `feedbackPercentage` / 100). */
  sellerScore?: number;
  /** Etsy: the buyer can personalise it (a differentiation lever). */
  customizable?: boolean;
  source: DataSource;
}

// ─── Reports (level 1) ────────────────────────────────────────────────────────
export type ReportKind = "TIKTOK" | "META_ADS" | "FACTORY" | "ARBITRAGE" | "HELIUM10";

export interface CallTrace { method: string; host: string; path: string; status: number; ms: number }

export const findingSchema = z.object({
  id: z.string(),
  severity: z.enum(["OPPORTUNITY", "RISK", "INFO"]),
  title: z.string().min(3),
  detail: z.string(),
  /** Ids of the report's items that support the finding. */
  evidence: z.array(z.string()).min(1),
  metrics: z.record(z.string(), z.union([z.number(), z.string(), z.boolean(), z.null()])).default({}),
});
export type Finding = z.infer<typeof findingSchema>;

export const reportSchema = z.object({
  kind: z.enum(["TIKTOK", "META_ADS", "FACTORY", "ARBITRAGE", "HELIUM10"]),
  agentKey: z.string(),
  mode: z.enum(["LIVE", "SANDBOX"]),
  query: z.string(),
  keywords: z.array(z.string()).min(1),
  markets: z.array(z.string()),
  generatedAt: z.string(),
  policyVersion: z.string(),
  sources: z.array(z.string()),
  items: z.array(z.object({ id: z.string() }).passthrough()),
  scores: z.record(z.string(), z.object({ score: z.number().min(0).max(1), components: z.record(z.string(), z.number()), notes: z.array(z.string()) })),
  findings: z.array(findingSchema),
  stats: z.object({ fetched: z.number().int().nonnegative(), kept: z.number().int().nonnegative(), dropped: z.record(z.string(), z.number().int()) }),
  calls: z.array(z.object({ method: z.string(), host: z.string(), path: z.string(), status: z.number(), ms: z.number() })),
  errors: z.array(z.object({ step: z.string(), message: z.string() })),
  inputHash: z.string().length(64),
  extra: z.record(z.string(), z.unknown()).default({}),
});

export interface ItemScore { score: number; components: Record<string, number>; notes: string[] }

export interface IntelligenceReport<I extends { id: string } = { id: string }> {
  kind: ReportKind;
  agentKey: string;
  mode: ConnectorMode;
  query: string;
  keywords: string[];
  markets: string[];
  generatedAt: string;
  policyVersion: string;
  sources: DataSource[];
  items: I[];
  scores: Record<string, ItemScore>;
  findings: Finding[];
  stats: { fetched: number; kept: number; dropped: Record<string, number> };
  calls: CallTrace[];
  errors: Array<{ step: string; message: string }>;
  inputHash: string;
  /** Kind-specific aggregates (hook breakdown, EU competition per marketplace…). */
  extra: Record<string, unknown>;
}

/** Validates the envelope and that every finding cites items of the same report (auditable evidence). */
export function validateReport(r: IntelligenceReport): IntelligenceReport {
  reportSchema.parse(r);
  const ids = new Set(r.items.map((i) => i.id));
  for (const f of r.findings) {
    const missing = f.evidence.filter((e) => !ids.has(e));
    if (missing.length) throw new Error(`Hallazgo ${f.id} cita items inexistentes: ${missing.join(", ")}`);
  }
  for (const id of Object.keys(r.scores)) if (!ids.has(id)) throw new Error(`Puntuación de un item inexistente: ${id}`);
  return r;
}

// ─── Manager brief (level 2) ──────────────────────────────────────────────────
export type ConflictType =
  | "VIRAL_NOT_PROFITABLE" | "PRICE_MISMATCH" | "MARGIN_KILL" | "EU_WINDOW_CLOSING" | "TEMU_PRICE_PRESSURE"
  | "AMAZON_RETAIL" | "COMPLIANCE_REVIEW" | "MISSING_SOURCE";

export interface Conflict {
  id: string;
  type: ConflictType;
  opportunityKey: string | null;
  title: string;
  /** What each source says. */
  positions: Array<{ agentKey: string; says: string }>;
  resolution: string;
  effect: "PENALISED" | "DISCARDED" | "FLAGGED" | "BOOSTED_URGENCY" | "NOTED";
}

export interface ScreeningMargin {
  region: "US" | "EU" | "UK";
  marketplace: string;
  price: number;
  currency: string;
  netRevenue: number;
  landedCost: number;
  referralFee: number;
  fulfillmentFee: number | null;
  margin: number | null;
  estimated: true;
  assumptions: string[];
}

export interface Opportunity {
  key: string;
  name: string;
  imageUrl?: string;
  score: number;
  components: { viral: number | null; ads: number | null; sourcing: number | null; arbitrage: number | null; margin: number | null };
  /** Share of the total weight that had data. */
  coverage: number;
  confidence: "HIGH" | "MEDIUM" | "LOW";
  evidence: { tiktok: string[]; ads: string[]; factory: string[]; presence: string[] };
  tiktok?: { markets: string[]; dailySales: number; growth7d: number; creators: number; commissionRate: number | null; engagementRate: number | null; price: number; currency: string; hooks: Record<string, number>; euDailySales: number };
  ads?: { count: number; maxDaysActive: number; winners: number; angles: Record<string, number>; offers: string[]; funnels: Record<string, number>; countries: string[] };
  factory?: { offerId: string; platform: string; supplier: string; unitCostUsd: number; moq: number; productionDays: number | null; oem: boolean; incoterm: string; offers: number };
  arbitrage?: { gapScore: number; bestTarget: string | null; perMarket: Record<string, number>; usStrength: number; direction: "US_TO_EU" | "EU_TO_US" | "NONE" };
  margins: ScreeningMargin[];
  compliance: Array<{ code: string; region: string; title: string }>;
  attributes: string[];
  conflicts: string[];
  reasons: string[];
}

export interface ManagerBrief {
  managerKey: string;
  query: string;
  keywords: string[];
  markets: string[];
  generatedAt: string;
  policyVersion: string;
  headline: string;
  sources: Array<{ agentKey: string; kind: ReportKind; status: "OK" | "FAILED" | "SKIPPED"; items: number; reliability: number; detail?: string }>;
  opportunities: Opportunity[];
  conflicts: Conflict[];
  noise: { dropped: number; reasons: Record<string, number>; examples: Array<{ name: string; reason: string }> };
  nicheContext: { helium10?: { competitors: number; avgReviews: number | null; top3Share: number | null; monthlyUnits: number | null; keywords: number } };
  inputHash: string;
}

// ─── Jarvis review (level 3) ──────────────────────────────────────────────────
export type ProposalAction = "VALIDATE" | "MORE_DATA" | "DISCARD";
export interface JarvisProposal { opportunityKey: string; name: string; action: ProposalAction; score: number; reason: string }
export interface JarvisReview { generatedAt: string; policyVersion: string; headline: string; proposals: JarvisProposal[] }

// ─── Swarm (missions, tasks, events) ─────────────────────────────────────────
export type TaskStatus = "QUEUED" | "RUNNING" | "SUCCEEDED" | "FAILED" | "SKIPPED";
export type MissionStatus = "QUEUED" | "RUNNING" | "SUCCEEDED" | "PARTIAL" | "FAILED";

export interface MissionPlan {
  query: string;
  niche: string;
  keywords: string[];
  markets: IntelMarket[];
  projectId: string | null;
  notes: string[];
}

export type SwarmEventType =
  | "mission.started" | "mission.completed"
  | "task.queued" | "task.started" | "task.progress" | "task.log" | "task.completed" | "task.failed" | "task.skipped"
  | "report.delivered" | "manager.conflict" | "manager.filtered" | "brief.ready" | "jarvis.proposal";

export interface SwarmEvent {
  /** Serial cursor (DB id); 0 before persistence. */
  id: number;
  missionId: string;
  taskId: string | null;
  agentKey: string | null;
  type: SwarmEventType;
  at: string;
  data: Record<string, unknown>;
}

export type { AdAngle, FunnelType, HookType, IntelMarket };
