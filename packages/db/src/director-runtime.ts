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
  AUTOPILOT_POLICY, DIRECTOR_POLICY, directorLines, directorOrders, directorPlan, directorTeam, localClock, teamVerdict,
  type DirectorBudget, type DirectorCandidate, type DirectorOrders, type DirectorPlan, type DirectorPolicy, type TeamFacts, type TeamProposal, type TeamVerdict,
} from "@evolvix/ops";
import { ORG } from "@evolvix/intelligence";
import type { Prisma, PrismaClient } from "@prisma/client";
import { getPrisma } from "./client.js";
import { activeGatekeeperPolicy } from "./learning.js";
import { AgentRunsRepo } from "./agent-runs.js";
import { PortfolioRepo } from "./portfolio.js";

const DEPARTMENT_AGENTS = ["HUNTER", "SOURCING", "CFO", "COMPLIANCE", "LISTING", "MEDIA_BUYER"] as const;
type Brief = { managerKey: string; evaluationId: string; recommendation: string; headline: string };

type Env = Record<string, string | undefined>;

export interface DirectorRun { id: string; plan: DirectorPlan; lines: string[] }

export function createDirectorRuntime(opts: { db?: PrismaClient; env?: Env; clock?: () => Date; policy?: DirectorPolicy } = {}) {
  const db = opts.db ?? getPrisma();
  const env = opts.env ?? process.env;
  const clock = opts.clock ?? (() => new Date());
  const policy = opts.policy ?? DIRECTOR_POLICY;
  const mode = env.EVOLVIX_MODE === "LIVE" ? "LIVE" : "SANDBOX";
  const repo = new PortfolioRepo(db);
  const agentRuns = new AgentRunsRepo(db);

  /** The latest evaluation of each product. */
  async function latestEvaluations(productIds: string[]) {
    if (!productIds.length) return new Map<string, { id: string; evaluatedAt: Date }>();
    const rows = await db.gatekeeperEvaluation.findMany({ where: { productId: { in: productIds } }, orderBy: [{ evaluatedAt: "desc" }, { id: "desc" }], select: { id: true, productId: true, evaluatedAt: true } });
    const out = new Map<string, { id: string; evaluatedAt: Date }>();
    for (const r of rows) if (r.productId && !out.has(r.productId)) out.set(r.productId, { id: r.id, evaluatedAt: r.evaluatedAt });
    return out;
  }

  /** What the team said about each evaluation: Jarvis's latest proposal (and the Heads' briefs in that turn) and each agent's latest report. */
  async function opinions(evaluationIds: string[]) {
    const proposals = await agentRuns.latestProposals(300);
    const turnIds = [...new Set(evaluationIds.map((e) => proposals.get(e)?.runId).filter((x): x is string => Boolean(x)))];
    const [turns, runs] = await Promise.all([
      turnIds.length ? db.agentRun.findMany({ where: { id: { in: turnIds } }, select: { id: true, output: true } }) : [],
      evaluationIds.length ? db.agentRun.findMany({
        where: { evaluationId: { in: evaluationIds }, agent: { in: [...DEPARTMENT_AGENTS] as never }, parentRunId: { not: null } },
        orderBy: [{ startedAt: "desc" }, { id: "desc" }], select: { id: true, agent: true, evaluationId: true, status: true, output: true, startedAt: true },
      }) : [],
    ]);
    const briefsOf = new Map(turns.map((t) => [t.id, ((t.output as { briefs?: Brief[] } | null)?.briefs ?? [])]));
    const agentsOf = new Map<string, Array<{ agent: string; runId: string; status: string; recommendation: string | null; summary: string | null; at: string }>>();
    for (const r of runs) {
      const list = agentsOf.get(r.evaluationId!) ?? [];
      if (list.some((x) => x.agent === r.agent)) continue; // newest per agent
      const rep = r.output as { recommendation?: string; summary?: string } | null;
      list.push({ agent: r.agent, runId: r.id, status: r.status, recommendation: rep?.recommendation ?? null, summary: rep?.summary ?? null, at: r.startedAt.toISOString() });
      agentsOf.set(r.evaluationId!, list);
    }
    return (evaluationId: string) => {
      const p = proposals.get(evaluationId);
      const briefs = p ? (briefsOf.get(p.runId) ?? []).filter((b) => b.evaluationId === evaluationId).map((b) => ({ managerKey: b.managerKey, recommendation: b.recommendation, headline: b.headline })) : [];
      const agents = agentsOf.get(evaluationId) ?? [];
      const proposal = p ? { type: p.type as TeamProposal, rationale: p.rationale ?? null, at: p.proposedAt.toISOString(), runId: p.runId } : null;
      const verdict: TeamVerdict = teamVerdict({ proposal, briefs, agents: agents.filter((a) => a.status === "SUCCEEDED") });
      return { proposal, briefs, agents, verdict };
    };
  }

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
    const evals = await latestEvaluations(ids);
    const said = await opinions([...evals.values()].map((e) => e.id));
    const candidates: DirectorCandidate[] = entries.map((e) => ({
      productId: e.candidateId, name: e.name, category: e.category, stage: stageOf.get(e.candidateId) ?? "DISCOVERED",
      input: { ...inputOf.get(e.candidateId)!, id: e.candidateId },
      totalScore: e.base.totalScore, verdict: e.base.verdict, robustness: e.robustness,
      priceCushion: e.breakingPoints.maxPriceDrop, costCushion: e.breakingPoints.maxCostIncrease,
      weakestMetric: e.weakestMetric, duplicate: e.duplicateOf !== null,
      // without today's Top 5 the gate is unknown (undefined); a product missing from a computed report never cleared it
      topGate: screened ? (gateOf.has(e.candidateId) ? gateOf.get(e.candidateId)! : "No evaluado en el Top 5 de hoy") : undefined,
      // the team works for the project: a veto moves the Director to the next candidate
      ...(evals.has(e.candidateId) ? { team: said(evals.get(e.candidateId)!.id).verdict } : {}),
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

  /** When the scouts last ran a mission the Director ordered (autopilot cycle results flagged `director`). */
  async function lastDirectorMissionAt(now: Date): Promise<string | null> {
    const since = new Date(now.getTime() - 3 * policy.team.missionEveryHours * 3_600_000);
    const cycles = await db.autopilotCycle.findMany({ where: { startedAt: { gte: since } }, orderBy: { startedAt: "desc" }, select: { startedAt: true, results: true } });
    for (const c of cycles) {
      const rs = (c.results ?? []) as Array<{ kind?: string; director?: boolean; status?: string; missionId?: string }>;
      if (rs.some((r) => r.kind === "MISSION" && r.director && r.status === "SUCCEEDED")) return c.startedAt.toISOString();
    }
    return null;
  }

  async function lastDirectorMission(now: Date) {
    const since = new Date(now.getTime() - 7 * 86_400_000);
    const cycles = await db.autopilotCycle.findMany({ where: { startedAt: { gte: since } }, orderBy: { startedAt: "desc" }, select: { results: true } });
    for (const c of cycles) {
      const r = ((c.results ?? []) as Array<{ kind?: string; director?: boolean; missionId?: string }>).find((x) => x.kind === "MISSION" && x.director && x.missionId);
      if (r) return r.missionId!;
    }
    return null;
  }

  /** The chosen product of the latest plan with its latest evaluation (null if none or it left the pipeline). */
  async function chosenNow() {
    const last = await latest();
    const c = last?.plan.chosen;
    if (!c) return null;
    const ev = (await latestEvaluations([c.productId])).get(c.productId);
    return ev ? { productId: c.productId, evaluationId: ev.id, name: c.name, category: c.category } : null;
  }

  /** What the Director commissions this cycle (`directorOrders`): the autopilot runs it within its caps. */
  async function orders(): Promise<DirectorOrders> {
    const now = clock();
    const chosen = await chosenNow();
    const said = chosen ? (await opinions([chosen.evaluationId]))(chosen.evaluationId) : null;
    return directorOrders({ now: now.toISOString(), mode, chosen, lastReviewAt: said?.proposal?.at ?? null, lastMissionAt: await lastDirectorMissionAt(now) }, policy);
  }

  /** The whole org chart and what each node is doing for the project right now (read only). */
  async function team() {
    const now = clock();
    const chosen = await chosenNow();
    const last = await latest();
    const date = localClock(now.toISOString(), AUTOPILOT_POLICY.timezone).date;
    const said = chosen ? (await opinions([chosen.evaluationId]))(chosen.evaluationId) : null;
    const missionId = chosen ? await lastDirectorMission(now) : null;
    const [mission, winners, improvements, alerts] = await Promise.all([
      missionId ? db.swarmMission.findUnique({ where: { id: missionId }, select: { id: true, status: true, createdAt: true, tasks: { select: { agentKey: true, status: true, message: true } }, briefs: { select: { brief: true }, take: 1 } } }) : null,
      db.winnersReport.findUnique({ where: { reportDate: date }, select: { picks: true, brands: true } }),
      db.improvementFinding.count({ where: { status: "OPEN" } }),
      chosen ? db.alert.count({ where: { productId: chosen.productId, status: { in: ["OPEN", "ACKNOWLEDGED"] } } }) : 0,
    ]);
    const report = winners?.picks as { picks?: Array<{ productId: string }>; screened?: Array<{ productId: string; gate: string | null }> } | null;
    const brands = (winners?.brands ?? []) as Array<{ codename: string; status: string; products: Array<{ productId: string }> }>;
    const screenedGate = chosen ? report?.screened?.find((x) => x.productId === chosen.productId) : undefined;
    const ord = chosen ? await orders() : { review: null, mission: null, notes: [] };
    const facts: TeamFacts = {
      now: now.toISOString(),
      org: ORG.map((n) => ({ key: n.key, name: n.name, level: n.level, department: n.department, reportsTo: n.reportsTo })),
      product: chosen ? { productId: chosen.productId, name: chosen.name, evaluationId: chosen.evaluationId } : null,
      agentRuns: said?.agents ?? [],
      jarvis: said?.proposal ? { runId: said.proposal.runId, at: said.proposal.at, proposal: said.proposal.type, rationale: said.proposal.rationale, briefs: said.briefs } : null,
      mission: mission ? {
        missionId: mission.id, at: mission.createdAt.toISOString(), status: mission.status,
        tasks: mission.tasks.map((t) => ({ agentKey: t.agentKey, status: t.status, message: t.message })),
        opportunities: ((mission.briefs[0]?.brief as { opportunities?: unknown[] } | undefined)?.opportunities ?? []).length,
      } : null,
      top5: report?.screened && chosen ? { date, picked: Boolean(report.picks?.some((p) => p.productId === chosen.productId)), gate: screenedGate ? screenedGate.gate : "No evaluado en el Top 5 de hoy" } : null,
      brand: chosen ? (brands.find((b) => b.products.some((p) => p.productId === chosen.productId)) ?? null) : null,
      openImprovements: improvements, productAlerts: alerts,
      plan: last ? { status: last.status, at: last.createdAt } : null,
      orders: ord,
      // plans saved before the launch desk have no `desk`
      desk: last?.plan.chosen?.desk ? { departments: last.plan.chosen.desk.departments, specialists: last.plan.chosen.desk.specialists } : null,
    };
    return directorTeam(facts);
  }

  return { run, latest, history, currentBudget, orders, team, policy };
}

export type DirectorRuntime = ReturnType<typeof createDirectorRuntime>;
