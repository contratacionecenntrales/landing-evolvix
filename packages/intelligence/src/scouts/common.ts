import { canonicalJson, sha256 } from "@evolvix/gatekeeper";
import type { ParsedRow } from "@evolvix/connectors";
import type { IntelSources } from "../connectors/sources.js";
import { INTEL_POLICY, type IntelPolicy } from "../policy.js";
import { validateReport, type CallTrace, type DataSource, type Finding, type IntelligenceReport, type ItemScore, type MissionPlan, type ReportKind } from "../types.js";

/** Thrown when a scout has nothing to do for this mission (task → SKIPPED with the reason). */
export class SkipScout extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = "SkipScout";
  }
}

/** Helium 10 exports of the mission's niche (active imports), if any. */
export interface Helium10Data {
  projectName: string;
  xray?: ParsedRow[];
  cerebro?: ParsedRow[];
  magnet?: ParsedRow[];
  establishedBrands?: string[];
}

/** What a scout receives: the plan, its own traced sources, the clock and a live channel to its terminal. */
export interface ScoutContext {
  agentKey: string;
  plan: MissionPlan;
  now: Date;
  sources: IntelSources;
  /** Calls traced by `sources` (filled as they happen). */
  calls: CallTrace[];
  policy: IntelPolicy;
  log(message: string): void;
  progress(fraction: number, message?: string): void;
  helium10?: (projectId: string) => Promise<Helium10Data | null>;
}

export type Scout = (ctx: ScoutContext) => Promise<IntelligenceReport>;

export function finalizeReport<I extends { id: string }>(
  ctx: ScoutContext,
  r: {
    kind: ReportKind; sources: DataSource[]; items: I[]; scores: Record<string, ItemScore>; findings: Finding[];
    stats: { fetched: number; kept: number; dropped: Record<string, number> }; errors: Array<{ step: string; message: string }>;
    extra: Record<string, unknown>; markets?: string[];
  },
): IntelligenceReport<I> {
  const report: IntelligenceReport<I> = {
    kind: r.kind, agentKey: ctx.agentKey, mode: ctx.sources.mode, query: ctx.plan.query, keywords: ctx.plan.keywords,
    markets: r.markets ?? ctx.plan.markets, generatedAt: ctx.now.toISOString(), policyVersion: (ctx.policy ?? INTEL_POLICY).version,
    sources: [...new Set(r.sources)], items: r.items, scores: r.scores, findings: r.findings, stats: r.stats,
    calls: [...ctx.calls], errors: r.errors, inputHash: sha256(canonicalJson(r.items)), extra: r.extra,
  };
  validateReport(report as IntelligenceReport);
  return report;
}

export const errMessage = (e: unknown): string => (e instanceof Error ? e.message : String(e));
export const round4 = (x: number): number => Math.round(x * 1e4) / 1e4;
export const pct = (x: number): string => `${(x * 100).toFixed(0)} %`;

/** Runs the jobs concurrently; failures are collected per step (one failing market does not stop the others). */
export async function settle<T>(jobs: Array<{ step: string; run: () => Promise<T> }>, errors: Array<{ step: string; message: string }>, onDone?: (done: number, total: number, step: string) => void): Promise<Array<{ step: string; value: T }>> {
  let done = 0;
  const res = await Promise.allSettled(jobs.map(async (j) => {
    try { return await j.run(); } finally { onDone?.(++done, jobs.length, j.step); }
  }));
  const out: Array<{ step: string; value: T }> = [];
  res.forEach((r, i) => {
    if (r.status === "fulfilled") out.push({ step: jobs[i]!.step, value: r.value });
    else errors.push({ step: jobs[i]!.step, message: errMessage(r.reason) });
  });
  return out;
}
