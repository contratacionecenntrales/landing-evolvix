import { sandboxContext, type AgentContext } from "@evolvix/agents";
import { evaluateCandidate, SANDBOX_CANDIDATES, SILICONE_CONTAINERS, type CandidateInput, type GatekeeperResult, type MarketplaceId } from "@evolvix/gatekeeper";
import { summarizeEvaluation, type DecisionType, type JarvisData, type PipelineProduct, type PipelineStage, type RecentRun, type MarketAlert } from "./data.js";

export interface SandboxEntry {
  productId: string;
  name: string;
  category: string;
  stage: PipelineStage;
  primaryMarketplace: MarketplaceId;
  projectId: string | null;
  projectName: string | null;
  /** Oldest first. */
  evaluations: Array<{ id: string; candidate: CandidateInput; result: GatekeeperResult }>;
  decisions: Array<{ type: DecisionType; rationale: string; decidedAt: string; decidedBy: string }>;
  extra: Partial<AgentContext>;
}

export const SANDBOX_NICHE = "Contenedores de silicona plegables (SANDBOX)";

/** In-memory JarvisData (tests, demo): the four SANDBOX candidates evaluated by the real Gatekeeper. */
export class InMemoryJarvisData implements JarvisData {
  readonly products: SandboxEntry[] = [];
  readonly runs: RecentRun[] = [];
  /** Market alerts as the sync jobs would leave them (tests / demo). */
  readonly alerts: MarketAlert[] = [];

  static async sandbox(asOf: Date): Promise<InMemoryJarvisData> {
    const d = new InMemoryJarvisData();
    const silicone = await sandboxContext(asOf.toISOString(), SILICONE_CONTAINERS);
    for (const c of SANDBOX_CANDIDATES) {
      const isSilicone = c.id === SILICONE_CONTAINERS.id;
      d.add(c, evaluateCandidate(c, { evaluatedAt: asOf }), {
        projectName: isSilicone ? SANDBOX_NICHE : null,
        extra: isSilicone ? { keywords: silicone.keywords!, reviews: silicone.reviews!, quotes: silicone.quotes! } : {},
      });
    }
    return d;
  }

  add(candidate: CandidateInput, result: GatekeeperResult, opts: { projectName?: string | null; extra?: Partial<AgentContext> } = {}): SandboxEntry {
    const productId = `prd_${candidate.id}`;
    let p = this.products.find((x) => x.productId === productId);
    if (!p) {
      p = {
        productId, name: candidate.product.name, category: candidate.product.category, stage: "SCREENING",
        primaryMarketplace: candidate.primaryMarketplace, projectId: opts.projectName ? `prj_${candidate.id}` : null,
        projectName: opts.projectName ?? null, evaluations: [], decisions: [], extra: opts.extra ?? {},
      };
      this.products.push(p);
    }
    p.evaluations.push({ id: `eval_${candidate.id}_${p.evaluations.length + 1}`, candidate, result });
    p.stage = result.verdict === "REJECT" ? "REJECTED" : "REVIEW";
    return p;
  }

  decide(productId: string, type: DecisionType, rationale: string, decidedAt: Date): void {
    const p = this.products.find((x) => x.productId === productId);
    if (!p) throw new Error(`unknown product ${productId}`);
    p.decisions.push({ type, rationale, decidedAt: decidedAt.toISOString(), decidedBy: "CEO" });
    p.stage = type === "APPROVE" ? "APPROVED" : type === "REJECT" ? "REJECTED" : "REVIEW";
  }

  async pipeline(): Promise<PipelineProduct[]> {
    return this.products.map((p) => {
      const [prev, last] = [p.evaluations[p.evaluations.length - 2], p.evaluations[p.evaluations.length - 1]];
      return {
        productId: p.productId, name: p.name, category: p.category, stage: p.stage, primaryMarketplace: p.primaryMarketplace,
        projectId: p.projectId, projectName: p.projectName,
        latest: last ? summarizeEvaluation(last.id, last.result, p.primaryMarketplace) : null,
        previous: prev ? summarizeEvaluation(prev.id, prev.result, p.primaryMarketplace) : null,
        lastDecision: p.decisions[p.decisions.length - 1] ?? null,
      };
    });
  }

  private find(evaluationId: string) {
    for (const p of this.products) {
      const e = p.evaluations.find((x) => x.id === evaluationId);
      if (e) return { p, e };
    }
    return null;
  }

  async evaluation(evaluationId: string) {
    const f = this.find(evaluationId);
    return f ? { productId: f.p.productId, name: f.p.name, stage: f.p.stage, primaryMarketplace: f.p.primaryMarketplace, result: f.e.result } : null;
  }

  async agentContext(evaluationId: string, asOf: Date): Promise<AgentContext | null> {
    const f = this.find(evaluationId);
    if (!f) return null;
    return {
      asOf: asOf.toISOString(), candidate: f.e.candidate, ...f.p.extra,
      productId: f.p.productId, evaluationId, ...(f.p.projectId ? { projectId: f.p.projectId } : {}),
    };
  }

  async marketAlerts(): Promise<MarketAlert[]> {
    return [...this.alerts];
  }

  async recentRuns(since: Date): Promise<RecentRun[]> {
    return this.runs.filter((r) => new Date(r.startedAt) >= since);
  }
}
