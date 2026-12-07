import type { Prisma, PrismaClient } from "@prisma/client";
import { comparePortfolios, evaluatePortfolio, type CandidateInput, type GatekeeperPolicy, type PortfolioDelta, type PortfolioResult } from "@evolvix/gatekeeper";

export type PortfolioSource = "CSV" | "PIPELINE" | "ROUND";
export interface BulkError { row: number; candidateId: string | null; message: string }

export interface CreatePortfolioRun {
  name: string;
  source: PortfolioSource;
  fileName?: string | null;
  mode: string;
  trigger: string;
  candidates: CandidateInput[];
  parseErrors?: BulkError[];
  previousRunId?: string | null;
}

const json = (v: unknown) => v as Prisma.InputJsonValue;

/**
 * Bulk analysis runs (análisis masivo). The run keeps its candidate inputs so a new round can re-run them
 * (same products, today's date and policy) and be compared with the previous one.
 */
export class PortfolioRepo {
  constructor(private readonly db: PrismaClient) {}

  create(input: CreatePortfolioRun) {
    return this.db.portfolioRun.create({
      data: {
        name: input.name, source: input.source, fileName: input.fileName ?? null, mode: input.mode, trigger: input.trigger,
        submitted: input.candidates.length, candidates: json(input.candidates), parseErrors: json(input.parseErrors ?? []),
        previousRunId: input.previousRunId ?? null,
      },
      select: { id: true },
    });
  }

  /** Runs the analysis (pure engine) and stores the result; a failure is stored too, never thrown away. */
  async run(id: string, now: Date, policy?: GatekeeperPolicy): Promise<PortfolioResult | null> {
    const row = await this.db.portfolioRun.findUnique({ where: { id }, select: { candidates: true, status: true } });
    if (!row) throw new Error(`Análisis desconocido: ${id}`);
    await this.db.portfolioRun.update({ where: { id }, data: { status: "RUNNING", startedAt: now } });
    try {
      const result = evaluatePortfolio(row.candidates as unknown[], { evaluatedAt: now, ...(policy ? { policy } : {}) });
      await this.db.portfolioRun.update({
        where: { id },
        data: {
          status: "SUCCEEDED", finishedAt: new Date(), result: json(result), policyVersion: result.policyVersion,
          gatekeeperPolicyVersion: result.gatekeeperPolicyVersion, evaluatedAt: new Date(result.evaluatedAt), inputHash: result.inputHash,
          submitted: result.stats.submitted, valid: result.stats.valid, finalists: result.stats.finalists,
        },
      });
      return result;
    } catch (e) {
      await this.db.portfolioRun.update({ where: { id }, data: { status: "FAILED", finishedAt: new Date(), error: e instanceof Error ? e.message : String(e) } });
      return null;
    }
  }

  list(limit = 20) {
    return this.db.portfolioRun.findMany({
      orderBy: { createdAt: "desc" }, take: limit,
      select: {
        id: true, name: true, source: true, fileName: true, status: true, mode: true, submitted: true, valid: true, finalists: true,
        createdAt: true, finishedAt: true, previousRunId: true, error: true, policyVersion: true,
      },
    });
  }

  async view(id: string) {
    const r = await this.db.portfolioRun.findUnique({ where: { id } });
    if (!r) return null;
    const result = (r.result ?? null) as PortfolioResult | null;
    let delta: PortfolioDelta | null = null;
    let previous: { id: string; name: string; createdAt: Date } | null = null;
    if (r.previousRunId && result) {
      const p = await this.db.portfolioRun.findUnique({ where: { id: r.previousRunId }, select: { id: true, name: true, createdAt: true, result: true } });
      if (p?.result) {
        delta = comparePortfolios(p.result as unknown as PortfolioResult, result);
        previous = { id: p.id, name: p.name, createdAt: p.createdAt };
      }
    }
    const { candidates: _c, result: _r, parseErrors, ...meta } = r;
    return { ...meta, parseErrors: parseErrors as unknown as BulkError[], result, delta, previous };
  }

  /** Candidate inputs of a run (new round, promotion of a finalist to the pipeline). */
  async candidates(id: string): Promise<CandidateInput[] | null> {
    const r = await this.db.portfolioRun.findUnique({ where: { id }, select: { candidates: true } });
    return r ? (r.candidates as unknown as CandidateInput[]) : null;
  }

  async meta(id: string) {
    return this.db.portfolioRun.findUnique({ where: { id }, select: { id: true, name: true, source: true, fileName: true } });
  }

  /** Latest successful pipeline round (the reference the weekly watch compares against). */
  latestPipelineRun() {
    return this.db.portfolioRun.findFirst({
      where: { source: "PIPELINE", status: "SUCCEEDED" }, orderBy: { createdAt: "desc" }, select: { id: true, result: true },
    });
  }

  /** Latest evaluation input of every product still in play (not archived): the pipeline as a batch. */
  async pipelineCandidates(): Promise<Array<{ productId: string; input: CandidateInput }>> {
    const products = await this.db.product.findMany({
      where: { stage: { not: "ARCHIVED" } },
      select: { id: true, evaluations: { orderBy: { evaluatedAt: "desc" }, take: 1, select: { input: true } } },
      orderBy: { createdAt: "asc" },
    });
    return products.filter((p) => p.evaluations[0]).map((p) => ({ productId: p.id, input: p.evaluations[0]!.input as unknown as CandidateInput }));
  }
}
