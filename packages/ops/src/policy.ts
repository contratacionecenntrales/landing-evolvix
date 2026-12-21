/**
 * Operations policy `evolvix-ops-2026.12`: schedules, queue behaviour and alert thresholds.
 * Configuration, not logic — change it by bumping the version.
 */
import type { MarketplaceId } from "@evolvix/gatekeeper";
import type { AlertSeverity } from "./alerts.js";

export interface OpsPolicy {
  version: string;
  schedule: { timezone: string; briefingCron: string; syncCron: string; studyCron: string; portfolioWatchCron: string; launchSalesCron: string; launchSalesEveryMinutes: number };
  /** Hours between two recalibrations triggered by the sales job (the readings now come every 2 h). */
  salesCalibrationEveryHours: number;
  /** Cross-market Amazon study: the marketplaces covered (one ASIN, every Amazon marketplace). */
  study: { marketplaces: readonly MarketplaceId[]; excludeStages: readonly string[] };
  /** Market Matrix (War Room, screen 5): the columns every product is read against. */
  matrix: { marketplaces: readonly MarketplaceId[] };
  /** Pipeline stages whose listings are no longer synchronised. */
  sync: { excludeStages: readonly string[] };
  /** Weekly watch of the pipeline under stress (F8): what counts as an eroded cushion between two rounds. */
  portfolioWatch: { priceCushionDropPts: number; costCushionDropPts: number };
  queue: { prefix: string; attempts: number; backoffMs: number; keepCompleted: number; keepFailed: number; concurrency: number };
  /** Agent runs in the job queue (F9): worker concurrency, waits and the stale-run sweep. */
  agents: {
    concurrency: number; pollMs: number; delegationTimeoutMs: number;
    staleQueuedMinutes: number; staleRunningMinutes: number; sweepEveryMinutes: number;
  };
  alerts: {
    priceDropPct: number; undercutPct: number; bsrWorsenPct: number; offerSurgePct: number; offerSurgeMin: number;
    feeIncreaseAbs: number; feeIncreasePct: number; marginErosionPts: number; notify: readonly AlertSeverity[];
  };
}

export const OPS_POLICY: OpsPolicy = {
  version: "evolvix-ops-2026.12",
  schedule: {
    timezone: "Europe/Madrid",
    /** Daily executive briefing, before the CEO's day starts. */
    briefingCron: "40 6 * * *",
    /** Marketplace sync (observations + fees → re-evaluation → alerts). */
    syncCron: "17 */6 * * *",
    /** Weekly cross-market Amazon study (Monday morning, before the weekly review). */
    studyCron: "23 7 * * 1",
    /** Weekly pipeline stress watch (after the study, before the weekly review). */
    portfolioWatchCron: "41 7 * * 1",
    /** F11 · sales of the launched products every 2 h (2026-12-21, for the live money on mission control; it was weekly). */
    launchSalesCron: "53 */2 * * *",
    launchSalesEveryMinutes: 120,
  },
  salesCalibrationEveryHours: 24,
  portfolioWatch: {
    /** Tolerable price cut shrinks by at least 3 points between rounds. */
    priceCushionDropPts: 0.03,
    /** Tolerable supplier-cost increase shrinks by at least 5 points. */
    costCushionDropPts: 0.05,
  },
  study: {
    marketplaces: ["AMAZON_US", "AMAZON_UK", "AMAZON_DE", "AMAZON_FR", "AMAZON_IT", "AMAZON_ES", "AMAZON_PT"],
    /** Every product gets a study (rejected ones included: markets change); archived ones do not. */
    excludeStages: ["ARCHIVED"],
  },
  matrix: { marketplaces: ["AMAZON_US", "AMAZON_UK", "AMAZON_DE", "AMAZON_FR", "AMAZON_IT", "AMAZON_ES", "AMAZON_PT", "WALMART_US", "TIKTOK_US", "TIKTOK_UK"] },
  sync: { excludeStages: ["REJECTED", "ARCHIVED"] },
  agents: {
    /** Agent runs the worker executes at once (each is a tool loop; LIVE runs wait on the Claude API). */
    concurrency: 3,
    /** How often a waiting Jarvis turn (or the run page) reads the runs' state. */
    pollMs: 400,
    /** A Jarvis turn stops waiting for its delegated runs after this long (they keep running; the turn reports them as pending). */
    delegationTimeoutMs: 5 * 60_000,
    /** A run still QUEUED after this long has no worker to take it → FAILED with the reason. */
    staleQueuedMinutes: 30,
    /** A run RUNNING this long lost its process (restart, crash) → FAILED (maxTurns × LIVE latency stays well below). */
    staleRunningMinutes: 20,
    sweepEveryMinutes: 5,
  },
  queue: {
    prefix: "evolvix",
    attempts: 3,
    backoffMs: 30_000,
    keepCompleted: 200,
    keepFailed: 500,
    concurrency: 1,
  },
  alerts: {
    /** Buy Box falls this much vs the previous observation. */
    priceDropPct: 0.08,
    /** Buy Box sits this much below our selling price. */
    undercutPct: 0.1,
    /** BSR number grows this much (worse rank). */
    bsrWorsenPct: 0.3,
    offerSurgePct: 0.5,
    offerSurgeMin: 3,
    /** Fees per unit rise by at least this much (local currency) or this share. */
    feeIncreaseAbs: 0.25,
    feeIncreasePct: 0.05,
    /** Primary net margin drop between evaluations. */
    marginErosionPts: 0.03,
    /** Only these severities are pushed to the external channel; every alert stays in-app. */
    notify: ["CRITICAL", "WARNING"],
  },
};
