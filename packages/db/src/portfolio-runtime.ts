import type { PrismaClient } from "@prisma/client";
import { evaluateCandidate, MARKETPLACE_PROFILES, type CandidateInput, type PortfolioResult } from "@evolvix/gatekeeper";
import { getPrisma } from "./client.js";
import { EvaluationsRepo } from "./evaluations.js";
import { activeGatekeeperPolicy } from "./learning.js";
import { PortfolioRepo, type BulkError, type PortfolioSource } from "./portfolio.js";

type Env = Record<string, string | undefined>;

/**
 * Composition root of the bulk analysis over Postgres. A run is created with its candidates and evaluated
 * in the BullMQ worker (REDIS_URL, queue «portfolio») or right here (no Redis, or the CLI). The engine is
 * pure; only this layer reads the clock.
 */
export function createPortfolioRuntime(opts: { db?: PrismaClient; env?: Env; clock?: () => Date; runner?: "web" | "worker" | "cli" } = {}) {
  const db = opts.db ?? getPrisma();
  const env = opts.env ?? process.env;
  const clock = opts.clock ?? (() => new Date());
  const runner = opts.runner ?? "web";
  const repo = new PortfolioRepo(db);
  const mode = env.EVOLVIX_MODE === "LIVE" ? "LIVE" : "SANDBOX";
  /** F10·E2: every analysis runs on the Gatekeeper policy in force when it starts. */
  const policy = async () => (await activeGatekeeperPolicy(db)).policy;

  async function start(input: { name: string; source: PortfolioSource; fileName?: string | null; trigger: string; candidates: CandidateInput[]; parseErrors?: BulkError[]; previousRunId?: string | null }) {
    const { id } = await repo.create({ ...input, mode });
    if (env.REDIS_URL && runner === "web") {
      const { enqueuePortfolioRun } = await import("@evolvix/ops/bull");
      await enqueuePortfolioRun(env.REDIS_URL, id);
      return { runId: id, mode: "queued" as const };
    }
    await repo.run(id, clock(), await policy());
    return { runId: id, mode: "inline" as const };
  }

  /** The whole pipeline (latest evaluation input of each product) as one batch. */
  async function fromPipeline(trigger: string, previousRunId: string | null = null) {
    const items = await repo.pipelineCandidates();
    if (!items.length) throw new Error("No hay productos evaluados en el pipeline.");
    // the candidate id is the product id: rounds compare product by product and alerts point at the product
    return start({ name: `Pipeline · ${items.length} productos`, source: "PIPELINE", trigger, candidates: items.map((i) => ({ ...i.input, id: i.productId })), previousRunId });
  }

  /**
   * A new round of a previous run: the same candidates re-evaluated now (today's date and policy) — or,
   * for a pipeline run, the pipeline as it stands today — compared with the previous round.
   */
  async function newRound(previousRunId: string, trigger: string) {
    const prev = await repo.meta(previousRunId);
    if (!prev) throw new Error(`Análisis desconocido: ${previousRunId}`);
    if (prev.source === "PIPELINE") return fromPipeline(trigger, previousRunId);
    const candidates = await repo.candidates(previousRunId);
    const base = prev.name.replace(/ · ronda \d+$/, "");
    const round = Number(/ · ronda (\d+)$/.exec(prev.name)?.[1] ?? 1) + 1;
    return start({ name: `${base} · ronda ${round}`, source: "ROUND", fileName: prev.fileName, trigger, candidates: candidates ?? [], previousRunId });
  }

  /**
   * Promote a finalist to the pipeline: niche «Lote · <run>» (its primary marketplace) + product + a full,
   * auditable Gatekeeper evaluation (triggeredBy portfolio:<run>). The CEO still decides in the Command Center.
   */
  async function promote(runId: string, candidateId: string) {
    const [meta, candidates] = await Promise.all([repo.meta(runId), repo.candidates(runId)]);
    const input = candidates?.find((c) => c.id === candidateId);
    if (!meta || !input) throw new Error(`Candidato ${candidateId} no encontrado en el análisis ${runId}.`);
    const title = `Lote · ${meta.name.replace(/ · ronda \d+$/, "")}`.slice(0, 120);
    const project = (await db.researchProject.findFirst({ where: { name: title } }))
      ?? (await db.researchProject.create({ data: { name: title, marketplace: input.primaryMarketplace, establishedBrands: [], notes: `Finalistas del análisis masivo ${runId}.` } }));
    const existing = await db.product.findFirst({ where: { projectId: project.id, name: input.product.name }, select: { id: true } });
    const result = evaluateCandidate(input, { evaluatedAt: clock(), policy: await policy() });
    const evaluation = await new EvaluationsRepo(db).save({
      input, result, projectId: project.id, ...(existing ? { productId: existing.id } : {}), triggeredBy: `portfolio:${runId}`,
    });
    return { evaluationId: evaluation.id, productId: evaluation.productId, projectId: project.id, verdict: result.verdict, currency: MARKETPLACE_PROFILES[input.primaryMarketplace].currency };
  }

  /**
   * F8 weekly watch: a new pipeline round evaluated right here (the caller is already a job), compared with
   * the latest successful pipeline round. null when no product has an evaluation.
   */
  async function pipelineRound(trigger: string) {
    const items = await repo.pipelineCandidates();
    if (!items.length) return null;
    const prev = await repo.latestPipelineRun();
    const { id } = await repo.create({
      name: `Vigilancia · ${items.length} productos`, source: "PIPELINE", mode, trigger: `watch:${trigger}`,
      candidates: items.map((i) => ({ ...i.input, id: i.productId })), previousRunId: prev?.id ?? null,
    });
    const result = await repo.run(id, clock(), await policy());
    if (!result) {
      const failed = await db.portfolioRun.findUnique({ where: { id }, select: { error: true } });
      throw new Error(`El análisis masivo del pipeline falló: ${failed?.error ?? id}`);
    }
    return {
      portfolioRunId: id, previousRunId: prev?.id ?? null, result,
      previous: (prev?.result ?? null) as PortfolioResult | null, productIds: items.map((i) => i.productId),
    };
  }

  const run = async (runId: string) => repo.run(runId, clock(), await policy());
  return { db, repo, start, fromPipeline, newRound, promote, run, pipelineRound };
}
export type PortfolioRuntime = ReturnType<typeof createPortfolioRuntime>;
