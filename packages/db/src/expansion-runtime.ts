/**
 * Llevar productos a otro país over the database (mercados por país).
 *
 * options(market): for every non-archived product with an evaluation, whether it can be evaluated in each Amazon of the
 * market with measured data (`expansionOption`: latest market study price + SP-API fees + the evaluation's import costs of
 * the same customs region). expand(): a new Gatekeeper evaluation per product with the READY markets added
 * (`triggeredBy: market:<KEY>:<origin>`, never moves the stage). Nothing is estimated and nothing is bought.
 */
import { evaluateCandidate, type CandidateInput, type MarketplaceId } from "@evolvix/gatekeeper";
import { EXPAND_POLICY, expandCandidate, expansionOption, expansionTargets, type ExpandOption, type ExpandPolicy, type MarketKey, type StudyRow } from "@evolvix/ops";
import type { PrismaClient } from "@prisma/client";
import { getPrisma } from "./client.js";
import { EvaluationsRepo } from "./evaluations.js";
import { activeGatekeeperPolicy } from "./learning.js";

export interface ExpansionProduct {
  productId: string;
  name: string;
  stage: string;
  verdict: string;
  score: number;
  evaluationId: string;
  options: ExpandOption[];
}

export interface ExpansionResult {
  productId: string;
  name: string;
  added: MarketplaceId[];
  evaluationId: string | null;
  verdict: string | null;
  score: number | null;
  error?: string;
}

export function createExpansionRuntime(opts: { db?: PrismaClient; clock?: () => Date; policy?: ExpandPolicy } = {}) {
  const db = opts.db ?? getPrisma();
  const clock = opts.clock ?? (() => new Date());
  const policy = opts.policy ?? EXPAND_POLICY;
  const evaluations = new EvaluationsRepo(db);

  async function options(market: MarketKey, productIds?: string[]): Promise<ExpansionProduct[]> {
    const targets = expansionTargets(market);
    const now = clock();
    const products = await db.product.findMany({
      where: { stage: { notIn: ["ARCHIVED", "REJECTED"] }, ...(productIds ? { id: { in: productIds } } : {}) },
      select: {
        id: true, name: true, stage: true,
        evaluations: { orderBy: [{ evaluatedAt: "desc" }, { id: "desc" }], take: 1, select: { id: true, input: true, verdict: true, totalScore: true } },
        marketStudies: { orderBy: [{ generatedAt: "desc" }, { createdAt: "desc" }], take: 1, select: { generatedAt: true, rows: true } },
      },
      orderBy: { createdAt: "asc" },
    });
    return products.flatMap((p) => {
      const e = p.evaluations[0];
      if (!e) return [];
      const input = e.input as unknown as CandidateInput;
      const st = p.marketStudies[0];
      const study = st ? { generatedAt: st.generatedAt.toISOString(), rows: st.rows as unknown as StudyRow[] } : null;
      return [{
        productId: p.id, name: p.name, stage: p.stage, verdict: e.verdict, score: Number(e.totalScore), evaluationId: e.id,
        options: targets.map((mp) => expansionOption(input, study, mp, now, policy)),
      }];
    }).sort((a, b) => Number(b.options.some((o) => o.status === "READY")) - Number(a.options.some((o) => o.status === "READY")) || b.score - a.score || a.productId.localeCompare(b.productId));
  }

  /** New evaluation with every READY market of `market` added, for the given products (or the best ones, up to the cap). */
  async function expand(market: MarketKey, origin: string, productIds?: string[]): Promise<ExpansionResult[]> {
    // one product per name (a re-import of the same product would spend the cap twice); best score first
    const names = new Set<string>();
    const ready = (await options(market, productIds))
      .filter((p) => p.options.some((o) => o.status === "READY") && !names.has(p.name) && Boolean(names.add(p.name)))
      .slice(0, policy.maxProductsPerRun);
    if (!ready.length) return [];
    const gatekeeper = (await activeGatekeeperPolicy(db)).policy;
    const out: ExpansionResult[] = [];
    for (const p of ready) {
      const add = p.options.filter((o) => o.status === "READY" && o.market).map((o) => o.market!);
      try {
        const last = await db.gatekeeperEvaluation.findUniqueOrThrow({ where: { id: p.evaluationId }, select: { input: true } });
        const next = expandCandidate(last.input as unknown as CandidateInput, add);
        const result = evaluateCandidate(next, { evaluatedAt: clock(), policy: gatekeeper });
        const saved = await evaluations.save({ input: next, result, productId: p.productId, triggeredBy: `market:${market}:${origin}`, keepStage: true });
        out.push({ productId: p.productId, name: p.name, added: add.map((m) => m.marketplace), evaluationId: saved.id, verdict: result.verdict, score: result.totalScore });
      } catch (err) {
        out.push({ productId: p.productId, name: p.name, added: [], evaluationId: null, verdict: null, score: null, error: (err instanceof Error ? err.message : String(err)).split("\n")[0]!.slice(0, 160) });
      }
    }
    return out;
  }

  return { options, expand, policy };
}
export type ExpansionRuntime = ReturnType<typeof createExpansionRuntime>;
