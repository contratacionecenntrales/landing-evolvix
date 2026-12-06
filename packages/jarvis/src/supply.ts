import type { DepartmentAgent } from "@evolvix/agents";
import type { GatekeeperPolicy } from "@evolvix/gatekeeper";
import { consolidateProductSupply, SUPPLY_ANALYSTS, type SupplyAnalyst, type SupplyBrief } from "@evolvix/intelligence";
import type { JarvisData } from "./data.js";
import type { DelegatedReport } from "./tools.js";

export const isSupplyAnalyst = (a: DepartmentAgent): a is SupplyAnalyst => (SUPPLY_ANALYSTS as readonly string[]).includes(a);

/**
 * Level 2 for the department agents: when Jarvis delegates to Sourcing, CFO or Compliance, their
 * reports go to the Head of Product & Supply Chain, who hands Jarvis one Supply Brief per product.
 */
export async function supplyBriefs(reports: DelegatedReport[], data: JarvisData, asOf: Date, gatekeeper: GatekeeperPolicy): Promise<SupplyBrief[]> {
  const byEval = new Map<string, DelegatedReport[]>();
  for (const r of reports) if (isSupplyAnalyst(r.agent)) byEval.set(r.evaluationId, [...(byEval.get(r.evaluationId) ?? []), r]);
  const out: SupplyBrief[] = [];
  for (const [evaluationId, rs] of byEval) {
    const e = await data.evaluation(evaluationId);
    if (!e) continue;
    const primary = e.result.unitEconomics[e.primaryMarketplace];
    out.push(consolidateProductSupply({
      evaluationId, productName: e.name, verdict: e.result.verdict, totalScore: e.result.totalScore,
      knockouts: e.result.knockouts.map((k) => k.message),
      primary: primary ? { marketplace: primary.marketplace, currency: primary.currency, netMargin: primary.netMargin, roi: primary.roi } : null,
      thresholds: { minNetMargin: gatekeeper.unitEconomics.minNetMargin, minRoi: gatekeeper.unitEconomics.minRoi },
    }, rs.map((r) => ({
      agent: r.agent as SupplyAnalyst, runId: r.runId, status: r.status, recommendation: r.recommendation, confidence: r.confidence, summary: r.summary,
      findings: r.report?.findings.map((f) => ({ title: f.title, severity: f.severity, detail: f.detail })) ?? [],
      metrics: r.report?.metrics ?? {}, actions: r.report?.actions ?? [], error: r.error,
    })), asOf));
  }
  return out;
}

/** Swarm port (Postgres SwarmRuntime in the web; absent in scripts/tests that do not need it). */
export interface MissionPort {
  launch(query: string, overrides?: { keywords?: string[]; markets?: string[] }): Promise<{
    missionId: string; mode: string; niche: string; keywords: string[]; markets: string[]; projectId: string | null;
  }>;
  recent(limit: number): Promise<MissionDigest[]>;
}

/** What Jarvis sees of a mission: the Manager's headline and its own proposals (never scout reports). */
export interface MissionDigest {
  missionId: string;
  query: string;
  status: string;
  createdAt: string;
  briefHeadline: string | null;
  headline: string | null;
  opportunities: number;
  conflicts: number;
  proposals: Array<{ opportunityKey: string; name: string; action: "VALIDATE" | "MORE_DATA" | "DISCARD"; score: number; reason: string }>;
}
