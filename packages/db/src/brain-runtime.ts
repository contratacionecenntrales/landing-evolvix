/**
 * El Cerebro over the database: gathers the facts the pure `brainThink` needs (the Director's latest plan, the Top 5 screen,
 * supplier threads and quotes, missions, spend) and its memory (earlier BrainCycle rows), and records each thought with
 * the orders that ran. The autopilot calls `think` before running a cycle and `record` after it.
 */
import {
  BRAIN_POLICY, brainThink, marketSpace, productInMarket, type MarketKey, directorMissionQuery, localClock, AUTOPILOT_POLICY,
  type BrainExec, type BrainFacts, type BrainMemory, type BrainPolicy, type BrainThought, type KrKey,
} from "@evolvix/ops";
import type { CandidateInput } from "@evolvix/gatekeeper";
import type { Prisma, PrismaClient } from "@prisma/client";
import { getPrisma } from "./client.js";
import { createDirectorRuntime } from "./director-runtime.js";
import { createReviewMiningRuntime } from "./reviews-runtime.js";
import { createSpendRuntime } from "./spend-runtime.js";

type Env = Record<string, string | undefined>;
const LOST_MISSION_MS = 6 * 3_600_000;

export interface BrainActionOutcome { brain?: string; kind: string; status: "SUCCEEDED" | "FAILED" }

export function createBrainRuntime(opts: { db?: PrismaClient; env?: Env; clock?: () => Date; policy?: BrainPolicy } = {}) {
  const db = opts.db ?? getPrisma();
  const env = opts.env ?? process.env;
  const clock = opts.clock ?? (() => new Date());
  const policy = opts.policy ?? BRAIN_POLICY;
  const mode: "LIVE" | "SANDBOX" = env.EVOLVIX_MODE === "LIVE" ? "LIVE" : "SANDBOX";
  const director = createDirectorRuntime({ db, env, clock });
  const spend = createSpendRuntime({ db, env, clock });
  const reviewMining = createReviewMiningRuntime({ db, env, clock });

  async function memory(): Promise<BrainMemory[]> {
    const rows = await db.brainCycle.findMany({ orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: policy.learning.memory, select: { createdAt: true, krs: true, executed: true } });
    return rows.map((r) => ({
      at: r.createdAt.toISOString(),
      progress: Object.fromEntries(((r.krs ?? []) as Array<{ key: KrKey; progress: number }>).map((k) => [k.key, k.progress])),
      executed: (r.executed ?? []) as Array<{ kind: BrainExec; kr: KrKey }>,
    }));
  }

  /**
   * What the brain perceives. In a country (market ≠ GLOBAL) it reads that country's Director plan and counts only that
   * country's products; missions, spend and memory are the company's (one autopilot works for every market).
   */
  async function facts(now: Date, market: MarketKey = "GLOBAL"): Promise<BrainFacts> {
    const space = marketSpace(market) ?? marketSpace("GLOBAL")!;
    const [setting, last, winners, allActive, lastMission, inFlight, spent, mem] = await Promise.all([
      db.autopilotSetting.findUnique({ where: { id: "autopilot" }, select: { paused: true, themes: true } }),
      director.latest(space.key),
      db.winnersReport.findFirst({ orderBy: { reportDate: "desc" }, select: { picks: true } }),
      db.product.findMany({ where: { stage: { in: [...AUTOPILOT_POLICY.activeStages] as never } }, select: { id: true, primaryMarketplace: true, listings: { select: { marketplace: true } }, evaluations: { orderBy: { evaluatedAt: "desc" }, take: 1, select: { verdict: true } } } }),
      db.swarmMission.findFirst({ orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { createdAt: true } }),
      db.swarmMission.count({ where: { status: { in: ["QUEUED", "RUNNING"] }, createdAt: { gte: new Date(now.getTime() - LOST_MISSION_MS) } } }),
      spend.today(),
      memory(),
    ]);
    const activeProducts = allActive.filter((p) => productInMarket(space, p));
    const inScope = new Set(activeProducts.map((p) => p.id));
    const chosen = last?.plan.chosen ?? null;
    const evaluation = chosen ? await db.gatekeeperEvaluation.findFirst({ where: { productId: chosen.productId }, orderBy: { evaluatedAt: "desc" }, select: { id: true, evaluatedAt: true, input: true } }) : null;
    const [quotesSet, threads] = chosen ? await Promise.all([
      db.productDataset.findFirst({ where: { productId: chosen.productId, kind: "SUPPLIER_QUOTES" }, orderBy: { createdAt: "desc" }, select: { rowCount: true } }),
      db.supplierThread.groupBy({ by: ["status"], where: { productId: chosen.productId }, _count: { _all: true } }),
    ]) : [null, [] as Array<{ status: string; _count: { _all: number } }>];
    const th = (...s: string[]) => threads.filter((t) => s.includes(t.status)).reduce((n, t) => n + t._count._all, 0);
    const sentThreads = chosen ? await db.supplierThread.count({ where: { productId: chosen.productId, lastSentAt: { not: null } } }) : 0;
    const screened = ((winners?.picks as { screened?: Array<{ productId: string; gate: string | null }> } | null)?.screened ?? [])
      .filter((x) => space.key === "GLOBAL" || inScope.has(x.productId));
    const base = chosen?.scenarios.find((s) => s.key === "BASE");
    const cons = chosen?.scenarios.find((s) => s.key === "CONSERVADOR");
    const input = evaluation?.input as CandidateInput | undefined;
    const themes = setting?.themes.length ? setting.themes : [...AUTOPILOT_POLICY.defaultThemes];
    const query = chosen ? (directorMissionQuery(chosen, mode) ?? themes[0] ?? null) : themes[0] ?? null;
    return {
      now: now.toISOString(), mode, paused: setting?.paused ?? false,
      plan: last ? {
        status: last.plan.status, productId: chosen?.productId ?? null, name: chosen?.name ?? null,
        evaluationId: evaluation?.id ?? null, evaluatedAt: evaluation?.evaluatedAt.toISOString() ?? null,
        baseRoi: base?.roi ?? null, baseProfitEur: base?.eur.profit ?? null, conservativeProfitEur: cons?.eur.profit ?? null,
        paybackDay: base?.paybackDay ?? null, rigorStatus: chosen?.rigor?.status ?? null, dataScore: chosen?.rigor?.data.score ?? null,
        weakData: (chosen?.rigor?.data.items ?? []).map((d) => ({ key: d.key, label: d.label, level: d.level, improve: d.improve })),
        teamReviewed: chosen?.team?.reviewed ?? false, vetoed: chosen?.team?.vetoed ?? false, qualifiedTop5: chosen?.qualifiedTop5 ?? false,
        hasReviews: Boolean(input?.reviews?.defectClusters?.length),
        conditions: chosen?.conditions ?? [],
      } : null,
      bench: {
        qualified: screened.filter((s) => s.gate === null).length,
        pass: activeProducts.filter((p) => p.evaluations[0]?.verdict === "PASS").length,
        active: activeProducts.length,
      },
      suppliers: {
        quotes: quotesSet?.rowCount ?? 0, shortlisted: th("READY", "SENT", "FOLLOWED_UP", "REPLIED", "QUOTED", "CLOSED"), contacted: sentThreads,
        replied: th("REPLIED", "QUOTED"), channel: mode === "LIVE" && Boolean(env.EVOLVIX_OUTREACH_WEBHOOK_URL),
      },
      missions: { inFlight: inFlight > 0, lastAt: lastMission?.createdAt.toISOString() ?? null, query },
      lastReplanAt: last?.createdAt ?? null,
      reviewMiningAvailable: !reviewMining.unconfigured,
      spendBlocked: spent.blocked,
      memory: mem,
    };
  }

  /** The current thought (nothing recorded). */
  async function think(now: Date = clock(), market: MarketKey = "GLOBAL"): Promise<BrainThought> {
    const t = brainThink(await facts(now, market), policy);
    // the memory is the autopilot's (global plan): a country's progress is not comparable with it, so no change is shown
    return market === "GLOBAL" ? t : { ...t, delta: null };
  }

  /** Records a thought and which of its orders ran (an order runs when its action succeeded; outreach runs every cycle). */
  async function record(thought: BrainThought, outcomes: BrainActionOutcome[], autopilotCycleId: string | null) {
    const ok = new Set(outcomes.filter((o) => o.status === "SUCCEEDED" && o.brain).map((o) => o.brain!));
    const outreachRan = outcomes.some((o) => o.kind === "OUTREACH" && o.status === "SUCCEEDED");
    const executed = thought.orders
      .filter((o) => o.status === "ORDENADA" && (o.kind === "OUTREACH" ? outreachRan : ok.has(o.key)))
      .map((o) => ({ kind: o.kind as BrainExec, kr: o.kr, key: o.key }));
    const orders = thought.orders.map((o) => ({ ...o, ran: executed.some((e) => e.key === o.key) }));
    return db.brainCycle.create({
      data: {
        autopilotCycleId, mode, policyVersion: thought.policyVersion, progress: thought.progress, constraint: thought.constraint?.key ?? null,
        krs: thought.krs as unknown as Prisma.InputJsonValue, orders: orders as unknown as Prisma.InputJsonValue,
        executed: executed as unknown as Prisma.InputJsonValue, learning: thought.learning as unknown as Prisma.InputJsonValue,
        thoughts: thought.thoughts as unknown as Prisma.InputJsonValue, createdAt: clock(),
      },
    });
  }

  /** The room: the thought now (for the market chosen), the last recorded cycles (the autopilot's, global) and the progress curve. */
  async function overview(limit = 48, market: MarketKey = "GLOBAL") {
    const now = clock();
    const [thought, rows] = await Promise.all([
      think(now, market),
      db.brainCycle.findMany({ orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: limit }),
    ]);
    const history = rows.map((r) => ({
      id: r.id, at: r.createdAt.toISOString(), progress: r.progress, constraint: r.constraint, autopilotCycleId: r.autopilotCycleId,
      orders: (r.orders ?? []) as unknown as Array<BrainThought["orders"][number] & { ran?: boolean }>,
      thoughts: (r.thoughts ?? []) as unknown as BrainThought["thoughts"],
    }));
    return { thought, history, mode, policy, market, localDate: localClock(now.toISOString(), AUTOPILOT_POLICY.timezone).date };
  }

  return { facts, think, record, overview, memory, policy };
}
export type BrainRuntime = ReturnType<typeof createBrainRuntime>;
