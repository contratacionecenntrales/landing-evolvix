import type { AgentContext, DepartmentAgent } from "@evolvix/agents";
import type { GatekeeperResult, MarketplaceId, Verdict } from "@evolvix/gatekeeper";

export type PipelineStage = "DISCOVERED" | "SCREENING" | "REVIEW" | "APPROVED" | "SOURCING" | "COMPLIANCE" | "LISTING" | "LAUNCHED" | "REJECTED" | "ARCHIVED";
export type DecisionType = "APPROVE" | "REJECT" | "HOLD";

export interface EvaluationSummary {
  evaluationId: string;
  evaluatedAt: string;
  policyVersion: string;
  totalScore: number;
  verdict: Verdict;
  verdictReasons: string[];
  knockouts: string[];
  warnings: string[];
  /** Metrics scored without complete data. */
  missingData: string[];
  markets: MarketplaceId[];
  primary: { marketplace: MarketplaceId; currency: string; sellingPrice: number; netProfit: number; netMargin: number; roi: number; complete: boolean } | null;
}

export interface PipelineProduct {
  productId: string;
  name: string;
  category: string;
  stage: PipelineStage;
  primaryMarketplace: MarketplaceId;
  projectId: string | null;
  projectName: string | null;
  latest: EvaluationSummary | null;
  previous: EvaluationSummary | null;
  lastDecision: { type: DecisionType; rationale: string; decidedAt: string; decidedBy: string } | null;
}

export interface RecentRun {
  runId: string;
  agent: DepartmentAgent | "JARVIS";
  status: "RUNNING" | "SUCCEEDED" | "FAILED" | "QUEUED" | "CANCELLED";
  task: string;
  startedAt: string;
  productName: string | null;
  recommendation: string | null;
  error: string | null;
}

/** Read port Jarvis uses to see the business (Prisma implementation in @evolvix/db). */
export interface JarvisData {
  pipeline(): Promise<PipelineProduct[]>;
  evaluation(evaluationId: string): Promise<{ productId: string; name: string; stage: PipelineStage; primaryMarketplace: MarketplaceId; result: GatekeeperResult } | null>;
  /** Department-agent context for an evaluation: candidate snapshot + niche keywords + latest reviews/quotes. */
  agentContext(evaluationId: string, asOf: Date): Promise<AgentContext | null>;
  recentRuns(since: Date): Promise<RecentRun[]>;
  /** Active marketplace alerts from the sync jobs (Phase 5). Optional: absent → none. */
  marketAlerts?(): Promise<MarketAlert[]>;
  /** F11: reminders of the learning loop (calibration waiting for the CEO, sales readings waiting for the TACoS). Optional. */
  learningNotice?(): Promise<LearningNotice>;
  /** The Project Director's latest plan for the first investment (with its launch desk). Optional: absent → not available. */
  projectPlan?(): Promise<ProjectSnapshot | null>;
}

/** What Jarvis reads of the Project Director's latest plan (a compact copy; the full plan lives in /director). */
export interface ProjectSnapshot {
  planId: string;
  planDate: string;
  status: string;
  headline: string;
  budgetEur: number;
  chosen: {
    productId: string;
    name: string;
    marketplace: string;
    units: number;
    moq: number;
    investment: { productEur: number; ppcEur: number; launchExtrasEur: number; totalEur: number };
    scenarios: Array<{ key: string; label: string; profitEur: number; roi: number; paybackDate: string | null; afterTaxEur: number | null }>;
    conditions: string[];
    risks: string[];
    desk: { headline: string; status: string; blockers: string[]; departments: Array<{ name: string; status: string; agents: Array<{ name: string; status: string; summary: string }> }> } | null;
    /** Dated steps from the plan date on, owner and who prepares them. */
    actions: Array<{ date: string; step: string; owner: string; kind: string; costEur: number | null; agent: string | null }>;
  } | null;
}

/** What the learning loop is waiting on from the CEO (F11). */
export interface LearningNotice {
  pendingCalibration: { runId: string; version: string; changes: number; createdAt: string } | null;
  awaitingTacos: Array<{ readingId: string; trackingId: string; productId: string; name: string; marketplace: string; readAt: string;
    /** F11·E2 · TACoS read from Amazon Ads (Sponsored Products), pre-filled for the CEO; null → to type. */
    suggestedTacos?: number | null }>;
}

/** Alert raised by the marketplace sync (Amazon Retail, undercut, fee increase…), as Jarvis sees it. */
export interface MarketAlert {
  id: string;
  severity: "CRITICAL" | "WARNING" | "INFO";
  kind: string;
  status: "OPEN" | "ACKNOWLEDGED";
  title: string;
  body: string;
  productId: string;
  productName: string;
  marketplace: MarketplaceId | null;
  lastSeenAt: string;
}

/** Compact, auditable view of a stored Gatekeeper result. */
export function summarizeEvaluation(evaluationId: string, r: GatekeeperResult, primary: MarketplaceId): EvaluationSummary {
  const ue = r.unitEconomics[primary];
  return {
    evaluationId,
    evaluatedAt: r.evaluatedAt,
    policyVersion: r.policyVersion,
    totalScore: r.totalScore,
    verdict: r.verdict,
    verdictReasons: r.verdictReasons,
    knockouts: r.knockouts.map((k) => `${k.metric}: ${k.message}`),
    warnings: r.flags.filter((f) => f.severity === "WARN").map((f) => `${f.metric}: ${f.message}`),
    missingData: r.metrics.filter((m) => !m.dataComplete).map((m) => m.id),
    markets: Object.keys(r.unitEconomics) as MarketplaceId[],
    primary: ue
      ? { marketplace: primary, currency: ue.currency, sellingPrice: ue.grossPrice, netProfit: ue.netProfit, netMargin: ue.netMargin, roi: ue.roi, complete: ue.complete }
      : null,
  };
}
