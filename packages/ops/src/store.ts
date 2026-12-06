import type { CandidateInput, GatekeeperResult } from "@evolvix/gatekeeper";
import type { Briefing } from "@evolvix/jarvis";
import type { FeeQuote, ListingRef, MarketObservation } from "@evolvix/marketplaces";
import type { AlertSeverity, DetectedAlert, OpenAlertRef } from "./alerts.js";

export type OpsJobKind = "MARKETPLACE_SYNC" | "DAILY_BRIEFING";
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
  saveBriefing(record: { runId: string; generatedAt: Date; trigger: string; briefing: Briefing; alerts: BriefingDigestAlert[]; delivery: Record<string, unknown> }): Promise<{ id: string }>;
}
