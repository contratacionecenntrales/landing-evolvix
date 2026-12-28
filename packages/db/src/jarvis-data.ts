import type { PrismaClient } from "@prisma/client";
import { keywordInsightsFromRows, type AgentContext } from "@evolvix/agents";
import type { CandidateInput, GatekeeperResult, MarketplaceId } from "@evolvix/gatekeeper";
import { summarizeEvaluation, type DecisionType, type JarvisData, type PipelineProduct, type RecentRun, type MarketAlert, type LearningNotice, type ProjectSnapshot } from "@evolvix/jarvis";
import type { DatasetsRepo } from "./datasets.js";
import type { ActiveRows, ImportsRepo } from "./imports.js";

const CEO_DECISIONS = ["APPROVE", "REJECT", "HOLD"] as const;

/** JarvisData over Prisma: pipeline, evaluations, agent contexts and recent runs. */
export class JarvisDataRepo implements JarvisData {
  constructor(private readonly db: PrismaClient, private readonly imports: ImportsRepo, private readonly datasets: DatasetsRepo) {}

  async pipeline(): Promise<PipelineProduct[]> {
    const products = await this.db.product.findMany({
      orderBy: { updatedAt: "desc" },
      take: 200,
      include: {
        project: { select: { name: true } },
        evaluations: { orderBy: { evaluatedAt: "desc" }, take: 2, select: { id: true, result: true } },
        decisions: { where: { type: { in: [...CEO_DECISIONS] } }, orderBy: { decidedAt: "desc" }, take: 1 },
      },
    });
    return products.map((p) => {
      const mp = p.primaryMarketplace as MarketplaceId;
      const [last, prev] = p.evaluations;
      const d = p.decisions[0];
      return {
        productId: p.id, name: p.name, category: p.category, stage: p.stage, primaryMarketplace: mp,
        projectId: p.projectId, projectName: p.project?.name ?? null,
        latest: last ? summarizeEvaluation(last.id, last.result as unknown as GatekeeperResult, mp) : null,
        previous: prev ? summarizeEvaluation(prev.id, prev.result as unknown as GatekeeperResult, mp) : null,
        lastDecision: d ? { type: d.type as DecisionType, rationale: d.rationale, decidedAt: d.decidedAt.toISOString(), decidedBy: d.decidedBy } : null,
      };
    });
  }

  async evaluation(evaluationId: string) {
    const e = await this.db.gatekeeperEvaluation.findUnique({
      where: { id: evaluationId },
      select: { result: true, product: { select: { id: true, name: true, stage: true, primaryMarketplace: true } } },
    });
    if (!e) return null;
    return {
      productId: e.product.id, name: e.product.name, stage: e.product.stage,
      primaryMarketplace: e.product.primaryMarketplace as MarketplaceId, result: e.result as unknown as GatekeeperResult,
    };
  }

  /** Candidate snapshot + the niche's active Cerebro/Magnet keywords + the latest pasted reviews/quotes. */
  async agentContext(evaluationId: string, asOf: Date): Promise<AgentContext | null> {
    const e = await this.db.gatekeeperEvaluation.findUnique({ where: { id: evaluationId }, select: { id: true, input: true, product: { select: { id: true, projectId: true } } } });
    if (!e) return null;
    const projectId = e.product.projectId;
    const noRows: ActiveRows = {};
    const [rows, data] = await Promise.all([projectId ? this.imports.activeRows(projectId) : noRows, this.datasets.active(e.product.id)]);
    const keywords = keywordInsightsFromRows(rows.CEREBRO ?? [], rows.MAGNET ?? []);
    return {
      asOf: asOf.toISOString(),
      candidate: e.input as unknown as CandidateInput,
      ...(keywords.length ? { keywords } : {}),
      ...(data.reviews.length ? { reviews: data.reviews } : {}),
      ...(data.quotes.length ? { quotes: data.quotes } : {}),
      ...(projectId ? { projectId } : {}),
      productId: e.product.id,
      evaluationId: e.id,
    };
  }

  async recentRuns(since: Date): Promise<RecentRun[]> {
    const runs = await this.db.agentRun.findMany({
      where: { startedAt: { gte: since } },
      orderBy: { startedAt: "desc" },
      take: 100,
      select: { id: true, agent: true, status: true, task: true, startedAt: true, error: true, output: true, product: { select: { name: true } } },
    });
    return runs.map((r) => ({
      runId: r.id, agent: r.agent, status: r.status, task: r.task, startedAt: r.startedAt.toISOString(),
      productName: r.product?.name ?? null, error: r.error,
      recommendation: ((r.output as { recommendation?: string } | null)?.recommendation) ?? null,
    }));
  }

  /** F11: what the learning loop waits on from the CEO. */
  async learningNotice(): Promise<LearningNotice> {
    const { createLearningRuntime } = await import("./learning.js");
    return createLearningRuntime({ db: this.db }).notice();
  }

  /** The Director's latest plan for the first investment, compact for Jarvis. */
  async projectPlan(): Promise<ProjectSnapshot | null> {
    const { createDirectorRuntime } = await import("./director-runtime.js");
    const last = await createDirectorRuntime({ db: this.db }).latest();
    if (!last) return null;
    const p = last.plan;
    const c = p.chosen;
    const after = new Map((c?.desk?.tax?.afterTax ?? []).map((a) => [a.key, a.afterTaxEur]));
    return {
      planId: last.id, planDate: p.date, status: p.status, headline: p.headline, budgetEur: p.budget.productEur,
      chosen: c ? {
        productId: c.productId, name: c.name, marketplace: c.marketplace, units: c.lot.units, moq: c.lot.moq,
        investment: c.investment,
        scenarios: c.scenarios.map((x) => ({ key: x.key, label: x.label, profitEur: x.eur.profit, roi: x.roi, paybackDate: x.paybackDate, afterTaxEur: after.get(x.key) ?? null })),
        conditions: c.conditions, risks: c.risks,
        desk: c.desk ? {
          headline: c.desk.headline, status: c.desk.status, blockers: c.desk.blockers,
          departments: c.desk.departments.map((d) => ({ name: d.name, status: d.status, agents: d.agents.map((a) => ({ name: a.name, status: a.status, summary: a.summary })) })),
        } : null,
        actions: c.actions.map((a) => ({ date: a.date, step: a.step, owner: a.owner, kind: a.kind, costEur: a.costEur, agent: a.agent ?? null })),
      } : null,
    };
  }

  async marketAlerts(): Promise<MarketAlert[]> {
    const rows = await this.db.alert.findMany({
      where: { status: { in: ["OPEN", "ACKNOWLEDGED"] } },
      orderBy: [{ severity: "asc" }, { lastSeenAt: "desc" }],
      take: 50,
      include: { product: { select: { name: true } } },
    });
    return rows.map((a) => ({
      id: a.id, severity: a.severity, kind: a.kind, status: a.status as "OPEN" | "ACKNOWLEDGED", title: a.title, body: a.body,
      productId: a.productId, productName: a.product.name, marketplace: (a.marketplace as MarketplaceId | null) ?? null,
      lastSeenAt: a.lastSeenAt.toISOString(),
    }));
  }
}
