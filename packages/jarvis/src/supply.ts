import type { DepartmentAgent } from "@evolvix/agents";
import type { GatekeeperPolicy } from "@evolvix/gatekeeper";
import {
  consolidateGrowthLaunch, consolidateProductSupply, GROWTH_ANALYSTS, GROWTH_MANAGER_KEY, SUPPLY_ANALYSTS, SUPPLY_MANAGER_KEY,
  type GrowthAnalyst, type ProductBrief, type SupplyAnalyst, type SupplyGatekeeperView,
} from "@evolvix/intelligence";
import type { JarvisData } from "./data.js";
import type { DelegatedReport } from "./tools.js";

export const isSupplyAnalyst = (a: DepartmentAgent): a is SupplyAnalyst => (SUPPLY_ANALYSTS as readonly string[]).includes(a);
export const isGrowthAnalyst = (a: DepartmentAgent): a is GrowthAnalyst => (GROWTH_ANALYSTS as readonly string[]).includes(a);
/** The Manager a department agent reports to, when it has one (Hunter reports straight to Jarvis here). */
export const managerOf = (a: DepartmentAgent): typeof SUPPLY_MANAGER_KEY | typeof GROWTH_MANAGER_KEY | null =>
  isSupplyAnalyst(a) ? SUPPLY_MANAGER_KEY : isGrowthAnalyst(a) ? GROWTH_MANAGER_KEY : null;

/**
 * Level 2 for the department agents: Sourcing, CFO and Compliance report to the Head of Product & Supply
 * Chain; Listing and Media Buyer to the Head of Growth & Launch. Each Manager hands Jarvis one brief per product.
 */
export async function productBriefs(reports: DelegatedReport[], data: JarvisData, asOf: Date, gatekeeper: GatekeeperPolicy): Promise<ProductBrief[]> {
  const groups = new Map<string, { manager: string; evaluationId: string; reports: DelegatedReport[] }>();
  for (const r of reports) {
    const manager = managerOf(r.agent);
    if (!manager) continue;
    const k = `${manager}:${r.evaluationId}`;
    const g = groups.get(k) ?? { manager, evaluationId: r.evaluationId, reports: [] };
    g.reports.push(r);
    groups.set(k, g);
  }
  const out: ProductBrief[] = [];
  for (const g of groups.values()) {
    const e = await data.evaluation(g.evaluationId);
    if (!e) continue;
    const primary = e.result.unitEconomics[e.primaryMarketplace];
    const view: SupplyGatekeeperView = {
      evaluationId: g.evaluationId, productName: e.name, verdict: e.result.verdict, totalScore: e.result.totalScore,
      knockouts: e.result.knockouts.map((k) => k.message),
      primary: primary ? { marketplace: primary.marketplace, currency: primary.currency, netMargin: primary.netMargin, roi: primary.roi } : null,
      thresholds: { minNetMargin: gatekeeper.unitEconomics.minNetMargin, minRoi: gatekeeper.unitEconomics.minRoi },
    };
    const analyst = (r: DelegatedReport) => ({
      runId: r.runId, status: r.status, recommendation: r.recommendation, confidence: r.confidence, summary: r.summary,
      findings: r.report?.findings.map((f) => ({ title: f.title, severity: f.severity, detail: f.detail })) ?? [],
      metrics: r.report?.metrics ?? {}, actions: r.report?.actions ?? [], error: r.error,
    });
    if (g.manager === SUPPLY_MANAGER_KEY) {
      out.push(consolidateProductSupply(view, g.reports.map((r) => ({ agent: r.agent as SupplyAnalyst, ...analyst(r) })), asOf));
    } else {
      const c = (await data.agentContext(g.evaluationId, asOf))?.candidate ?? null;
      const units = c?.sourcing.unitsPerShipment ?? null;
      out.push(consolidateGrowthLaunch({
        ...view,
        sellsOnTikTok: Object.keys(e.result.unitEconomics).some((m) => m.startsWith("TIKTOK")) || (c?.markets.some((m) => m.marketplace.startsWith("TIKTOK")) ?? false),
        inventoryCost: primary && units ? primary.landed.total * units : null,
      }, g.reports.map((r) => ({ agent: r.agent as GrowthAnalyst, ...analyst(r) })), asOf));
    }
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
