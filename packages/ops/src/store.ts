import type { CandidateInput, GatekeeperResult } from "@evolvix/gatekeeper";
import type { Briefing } from "@evolvix/jarvis";
import type { FeeQuote, ListingRef, MarketObservation } from "@evolvix/marketplaces";
import type { MarketStudyResult } from "./study.js";
import type { AlertSeverity, DetectedAlert, OpenAlertRef } from "./alerts.js";

export type OpsJobKind = "MARKETPLACE_SYNC" | "DAILY_BRIEFING" | "MARKET_STUDY" | "PORTFOLIO_WATCH" | "LAUNCH_SALES" | "COMPETITOR_WATCH";
export type OpsRunStatus = "RUNNING" | "SUCCEEDED" | "PARTIAL" | "FAILED";

export interface LatestEvaluation {
  evaluationId: string;
  productId: string;
  productName: string;
  input: CandidateInput;
  result: GatekeeperResult;
}

export interface StoredAlert extends OpenAlertRef {
  kind: string;
  severity: AlertSeverity;
  title: string;
  firstSeenAt: string;
}

/** A product to study across the Amazon marketplaces: its reference ASIN. */
export interface StudyTarget { productId: string; productName: string; asin: string }

export interface BriefingDigestAlert { id: string; severity: AlertSeverity; kind: string; title: string; productId: string; firstSeenAt: string }

/** Persistence port of the operations jobs (implemented by `OpsRepo` in @evolvix/db). */
export interface OpsStore {
  startRun(kind: OpsJobKind, trigger: string, startedAt: Date): Promise<{ id: string }>;
  finishRun(id: string, status: OpsRunStatus, finishedAt: Date, stats: Record<string, unknown>, error?: string): Promise<void>;
  /** Listings with an external id of products still in the pipeline (not REJECTED/ARCHIVED). */
  listingsToSync(productIds?: string[]): Promise<ListingRef[]>;
  lastObservation(listingId: string): Promise<MarketObservation | null>;
  saveObservation(listingId: string, obs: MarketObservation, runId: string): Promise<void>;
  lastFeeQuote(listingId: string): Promise<FeeQuote | null>;
  saveFeeQuote(listingId: string, quote: FeeQuote, runId: string): Promise<void>;
  latestEvaluation(productId: string): Promise<LatestEvaluation | null>;
  saveEvaluation(productId: string, input: CandidateInput, result: GatekeeperResult, triggeredBy: string): Promise<{ id: string }>;
  openAlerts(): Promise<StoredAlert[]>;
  /** Create, or refresh the OPEN alert with the same key. */
  upsertAlert(alert: DetectedAlert, at: Date, runId: string): Promise<{ id: string; created: boolean }>;
  resolveAlerts(ids: string[], at: Date, reason: string): Promise<number>;
  /** Products with an Amazon ASIN (any marketplace), not in the excluded stages. */
  studyTargets(productIds?: string[]): Promise<StudyTarget[]>;
  saveMarketStudy(runId: string, study: MarketStudyResult): Promise<{ id: string }>;
  saveBriefing(record: { runId: string; generatedAt: Date; trigger: string; briefing: Briefing; alerts: BriefingDigestAlert[]; delivery: Record<string, unknown> }): Promise<{ id: string }>;
}
