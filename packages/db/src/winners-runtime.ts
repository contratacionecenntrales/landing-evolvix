/**
 * F17 · Plataforma y Resultados over the database: the Analista Top 5 and the Arquitecto de marcas.
 *
 * run(): the whole pipeline (latest evaluation input of every product) is stressed with the policy in force
 * (`evaluatePortfolio`), the pure `dailyTopPicks` keeps the products that clear every gate and the best 5, and
 * `brandArchitecture` groups the qualified winners plus the products already approved or launched (with PASS) into
 * brand proposals by sector and sub-niche. One WinnersReport per local date; recomputing the same day replaces it.
 * It reads and reports: no evaluation is stored, no stage moves.
 */
import { evaluatePortfolio, type CandidateInput, type PortfolioEntry } from "@evolvix/gatekeeper";
import {
  AUTOPILOT_POLICY, brandArchitecture, dailyTopPicks, localClock, WINNERS_POLICY, winnersLines,
  type BrandProductInput, type BrandProposal, type TopPicksReport, type WinnersPolicy,
  type ForecastLearning,
} from "@evolvix/ops";
import type { Prisma, PrismaClient } from "@prisma/client";
import { getPrisma } from "./client.js";
import { activeGatekeeperPolicy } from "./learning.js";
import { PortfolioRepo } from "./portfolio.js";

type Env = Record<string, string | undefined>;
const APPROVED_STAGES = ["APPROVED", "SOURCING", "COMPLIANCE", "LISTING", "LAUNCHED"];

export interface WinnersRun {
  reportDate: string;
  report: TopPicksReport;
  brands: BrandProposal[];
  lines: string[];
}

export function createWinnersRuntime(opts: { db?: PrismaClient; env?: Env; clock?: () => Date; policy?: WinnersPolicy } = {}) {
  const db = opts.db ?? getPrisma();
  const env = opts.env ?? process.env;
  const clock = opts.clock ?? (() => new Date());
  const policy = opts.policy ?? WINNERS_POLICY;
  const mode = env.EVOLVIX_MODE === "LIVE" ? "LIVE" : "SANDBOX";
  const repo = new PortfolioRepo(db);

  async function run(trigger: string): Promise<WinnersRun> {
    const now = clock();
    const reportDate = localClock(now.toISOString(), AUTOPILOT_POLICY.timezone).date;
    const items = await repo.pipelineCandidates();
    const gatekeeper = (await activeGatekeeperPolicy(db)).policy;
    // the candidate id becomes the product id, so the round compares and links product by product
    const portfolio = items.length ? evaluatePortfolio(items.map((i) => ({ ...i.input, id: i.productId } as CandidateInput)), { evaluatedAt: now, policy: gatekeeper }) : null;
    const entries: PortfolioEntry[] = portfolio?.entries ?? [];
    const ids = entries.map((e) => e.candidateId);
    const [products, alerts] = await Promise.all([
      ids.length ? db.product.findMany({ where: { id: { in: ids } }, select: { id: true, stage: true } }) : [],
      ids.length ? db.alert.findMany({ where: { productId: { in: ids }, status: { in: ["OPEN", "ACKNOWLEDGED"] } }, select: { productId: true, kind: true } }) : [],
    ]);
    const facts = products.map((p) => ({ productId: p.id, stage: p.stage as string, openAlerts: alerts.filter((a) => a.productId === p.id).map((a) => a.kind as string) }));
    const { qualifiedEntries, ...report } = dailyTopPicks(entries, facts, reportDate, policy, await forecastLearning(gatekeeper));

    const stageOf = new Map(facts.map((f) => [f.productId, f.stage]));
    const toBrand = (e: PortfolioEntry, source: BrandProductInput["source"]): BrandProductInput => ({
      productId: e.candidateId, name: e.name, category: e.category, totalScore: e.base.totalScore, sellingPrice: e.base.sellingPrice,
      currency: e.currency, marketplaces: [e.primaryMarketplace, ...inputMarkets(items.find((i) => i.productId === e.candidateId)?.input)], metricScores: e.metricScores, source,
    });
    const approved = entries.filter((e) => APPROVED_STAGES.includes(stageOf.get(e.candidateId) ?? "") && e.base.verdict === "PASS" && !e.duplicateOf);
    const brands = brandArchitecture([...qualifiedEntries.map((e) => toBrand(e, "WINNER")), ...approved.map((e) => toBrand(e, "APPROVED"))], policy);
    const lines = winnersLines(report, brands);

    const data = {
      trigger, mode, policyVersion: policy.version, gatekeeperPolicyVersion: gatekeeper.version,
      picks: report as unknown as Prisma.InputJsonValue, brands: brands as unknown as Prisma.InputJsonValue,
      stats: { evaluated: report.evaluated, qualified: report.qualified, picks: report.picks.length, brands: brands.filter((b) => b.status === "PROPUESTA").length, lines } as Prisma.InputJsonValue,
    };
    await db.winnersReport.upsert({ where: { reportDate }, create: { reportDate, ...data }, update: data });
    return { reportDate, report, brands, lines };
  }

  /** F17·E2 · forecast bias of real launches from the last calibration, with the knockouts of the Gatekeeper policy in force. */
  async function forecastLearning(gatekeeper: { unitEconomics: { minNetMargin: number; minRoi: number } }): Promise<ForecastLearning | null> {
    const cal = await db.calibrationRun.findFirst({ orderBy: { createdAt: "desc" }, select: { id: true, mature: true, result: true } });
    const fc = (cal?.result as { forecast?: Record<string, { bias: number | null } | undefined> } | null)?.forecast;
    if (!cal || !fc) return null;
    return {
      calibrationId: cal.id, mature: cal.mature,
      bias: { netMargin: fc.netMargin?.bias ?? null, roi: fc.roi?.bias ?? null, price: fc.price?.bias ?? null },
      minNetMargin: gatekeeper.unitEconomics.minNetMargin, minRoi: gatekeeper.unitEconomics.minRoi,
    };
  }

  /** Today's report (local date), or null when it has not run yet today. */
  async function today() {
    const date = localClock(clock().toISOString(), AUTOPILOT_POLICY.timezone).date;
    return read(await db.winnersReport.findUnique({ where: { reportDate: date } }));
  }

  async function latest() {
    return read(await db.winnersReport.findFirst({ orderBy: { reportDate: "desc" } }));
  }

  async function history(limit = 7) {
    const rows = await db.winnersReport.findMany({ orderBy: { reportDate: "desc" }, take: limit });
    return rows.map((r) => read(r)!);
  }

  /** Sub-niche missions the brand plans ask for (the autopilot adds them to its rotation in LIVE). */
  async function brandThemes() {
    const r = await latest();
    return (r?.brands ?? []).filter((b) => b.status === "PROPUESTA").flatMap((b) => b.missionThemes).slice(0, 6);
  }

  function read(row: { reportDate: string; trigger: string; mode: string; policyVersion: string; gatekeeperPolicyVersion: string; picks: unknown; brands: unknown; updatedAt: Date } | null) {
    if (!row) return null;
    return {
      reportDate: row.reportDate, trigger: row.trigger, mode: row.mode, policyVersion: row.policyVersion, gatekeeperPolicyVersion: row.gatekeeperPolicyVersion,
      report: row.picks as TopPicksReport, brands: row.brands as BrandProposal[], updatedAt: row.updatedAt.toISOString(),
    };
  }

  return { run, today, latest, history, brandThemes, policy };
}

function inputMarkets(input: CandidateInput | undefined): string[] {
  return input ? input.markets.map((m) => m.marketplace as string) : [];
}

export type WinnersRuntime = ReturnType<typeof createWinnersRuntime>;
