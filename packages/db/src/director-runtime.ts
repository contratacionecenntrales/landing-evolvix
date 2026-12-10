/**
 * Director de Proyecto over the database.
 *
 * run(): the pipeline (latest evaluation input of every product) is stressed with the Gatekeeper policy in force
 * (`evaluatePortfolio`, as the Top 5) and each product gets the facts the pure `directorPlan` needs: verdict, score,
 * robustness, cushions, duplicate, stage and the first Top 5 gate it fails today (`WinnersReport.picks.screened`). The
 * forecast price bias of real launches (last calibration) makes the conservative scenario prudent. The plan is stored
 * (DirectorPlan) with the budget used; the next run without a budget reuses the last one (default: the policy's 6.000 €).
 * It reads and plans: no evaluation is stored, no stage moves, nothing is bought or paid.
 */
import { evaluatePortfolio, type CandidateInput } from "@evolvix/gatekeeper";
import {
  AUTOPILOT_POLICY, DIRECTOR_POLICY, directorLines, directorPlan, localClock,
  type DirectorBudget, type DirectorCandidate, type DirectorPlan, type DirectorPolicy,
} from "@evolvix/ops";
import type { Prisma, PrismaClient } from "@prisma/client";
import { getPrisma } from "./client.js";
import { activeGatekeeperPolicy } from "./learning.js";
import { PortfolioRepo } from "./portfolio.js";

type Env = Record<string, string | undefined>;

export interface DirectorRun { id: string; plan: DirectorPlan; lines: string[] }

export function createDirectorRuntime(opts: { db?: PrismaClient; env?: Env; clock?: () => Date; policy?: DirectorPolicy } = {}) {
  const db = opts.db ?? getPrisma();
  const env = opts.env ?? process.env;
  const clock = opts.clock ?? (() => new Date());
  const policy = opts.policy ?? DIRECTOR_POLICY;
  const mode = env.EVOLVIX_MODE === "LIVE" ? "LIVE" : "SANDBOX";
  const repo = new PortfolioRepo(db);

  /** The budget of the last plan (the CEO's choice), or the policy's default. */
  async function currentBudget(): Promise<DirectorBudget> {
    const last = await db.directorPlan.findFirst({ orderBy: { createdAt: "desc" }, select: { productEur: true, ppcCapEur: true, includeLaunchExtras: true } });
    return last
      ? { productEur: last.productEur, ppcCapEur: last.ppcCapEur, includeLaunchExtras: last.includeLaunchExtras }
      : { productEur: policy.budget.productEur, ppcCapEur: null, includeLaunchExtras: true };
  }

  async function run(trigger: string, budget?: Partial<DirectorBudget>, createdBy?: string): Promise<DirectorRun> {
    const now = clock();
    const date = localClock(now.toISOString(), AUTOPILOT_POLICY.timezone).date;
    const b = { ...(await currentBudget()), ...budget };
    if (!(b.productEur > 0) || b.productEur > 10_000_000) throw new Error("El presupuesto de producto debe estar entre 1 € y 10.000.000 €.");
    if (b.ppcCapEur !== null && !(b.ppcCapEur >= 0)) throw new Error("El tope de PPC no puede ser negativo.");

    const gatekeeper = (await activeGatekeeperPolicy(db)).policy;
    const items = await repo.pipelineCandidates();
    const portfolio = items.length ? evaluatePortfolio(items.map((i) => ({ ...i.input, id: i.productId } as CandidateInput)), { evaluatedAt: now, policy: gatekeeper }) : null;
    const entries = portfolio?.entries ?? [];
    const ids = entries.map((e) => e.candidateId);
    const [products, winners, cal] = await Promise.all([
      ids.length ? db.product.findMany({ where: { id: { in: ids } }, select: { id: true, stage: true } }) : [],
      db.winnersReport.findUnique({ where: { reportDate: date }, select: { picks: true } }),
      db.calibrationRun.findFirst({ orderBy: { createdAt: "desc" }, select: { mature: true, result: true } }),
    ]);
    const screened = (winners?.picks as { screened?: Array<{ productId: string; gate: string | null }> } | null)?.screened;
    const gateOf = new Map((screened ?? []).map((s) => [s.productId, s.gate]));
    const stageOf = new Map(products.map((p) => [p.id, p.stage as string]));
    const inputOf = new Map(items.map((i) => [i.productId, i.input]));
    const candidates: DirectorCandidate[] = entries.map((e) => ({
      productId: e.candidateId, name: e.name, category: e.category, stage: stageOf.get(e.candidateId) ?? "DISCOVERED",
      input: { ...inputOf.get(e.candidateId)!, id: e.candidateId },
      totalScore: e.base.totalScore, verdict: e.base.verdict, robustness: e.robustness,
      priceCushion: e.breakingPoints.maxPriceDrop, costCushion: e.breakingPoints.maxCostIncrease,
      weakestMetric: e.weakestMetric, duplicate: e.duplicateOf !== null,
      // without today's Top 5 the gate is unknown (undefined); a product missing from a computed report never cleared it
      topGate: screened ? (gateOf.has(e.candidateId) ? gateOf.get(e.candidateId)! : "No evaluado en el Top 5 de hoy") : undefined,
    }));
    const fc = (cal?.result as { forecast?: { price?: { bias: number | null } } } | null)?.forecast;
    const priceBias = cal && cal.mature >= 5 ? fc?.price?.bias ?? null : null;

    const plan = directorPlan({ date, budget: b, candidates, receivingDays: gatekeeper.leadTime.receivingDays, priceBias }, policy);
    const row = await db.directorPlan.create({
      data: {
        planDate: date, trigger, mode, policyVersion: policy.version, gatekeeperPolicyVersion: gatekeeper.version, status: plan.status,
        productEur: b.productEur, ppcCapEur: b.ppcCapEur, includeLaunchExtras: b.includeLaunchExtras, productId: plan.chosen?.productId ?? null,
        plan: plan as unknown as Prisma.InputJsonValue, createdBy: createdBy ?? null,
      },
    });
    return { id: row.id, plan, lines: directorLines(plan) };
  }

  async function latest() {
    const row = await db.directorPlan.findFirst({ orderBy: { createdAt: "desc" } });
    return row ? read(row) : null;
  }

  async function history(limit = 10) {
    const rows = await db.directorPlan.findMany({ orderBy: { createdAt: "desc" }, take: limit });
    return rows.map(read);
  }

  function read(row: { id: string; planDate: string; trigger: string; mode: string; policyVersion: string; gatekeeperPolicyVersion: string; status: string; plan: unknown; createdBy: string | null; createdAt: Date }) {
    return {
      id: row.id, planDate: row.planDate, trigger: row.trigger, mode: row.mode, policyVersion: row.policyVersion,
      gatekeeperPolicyVersion: row.gatekeeperPolicyVersion, status: row.status, createdBy: row.createdBy,
      createdAt: row.createdAt.toISOString(), plan: row.plan as DirectorPlan,
    };
  }

  return { run, latest, history, currentBudget, policy };
}

export type DirectorRuntime = ReturnType<typeof createDirectorRuntime>;
