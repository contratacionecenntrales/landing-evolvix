/**
 * F15 · Empresa en piloto automático over the database.
 *
 * One cycle: gather the facts → `planAutopilotCycle` (pure) → run each action → record everything in AutopilotCycle:
 * - MISSION: a swarm mission on the next theme (the same engine as the War Room: queue or this process);
 * - REEVALUATE: the Gatekeeper on the stored input with today's date and the policy in force (never moves the stage);
 * - REVIEW: a Jarvis turn focused on the evaluation with the six agents → a proposal for the CEO (Jarvis never decides);
 * - WINNERS (F17): the Analista Top 5 and the Arquitecto de marcas, once a day (WinnersReport).
 * The daily report and the CEO inbox (money and irreversible decisions) are read from the same tables.
 */
import { monotonicClock } from "@evolvix/agents";
import { evaluateCandidate, type CandidateInput } from "@evolvix/gatekeeper";
import { createEmbedder, createJarvisLlms, JarvisCore, JarvisMemory } from "@evolvix/jarvis";
import type { JarvisReview } from "@evolvix/intelligence";
import {
  AUTOPILOT_POLICY, autopilotReport, DELEGATION_POLICY, planDelegatedDecisions, localClock,
  type DelegatedDecision, type DelegationFacts, type DelegationPlan, type DelegationPolicy, type LaunchReading, automationCatalog, ceoInbox, createNotifier, IMPROVEMENT_POLICY, OPS_POLICY, planAutopilotCycle,
  type AutopilotAction, type AutopilotFacts, type AutopilotPlan, type AutopilotPolicy, type InboxFacts, type Notifier,
  type InventoryPlan,
} from "@evolvix/ops";
import type { Prisma, PrismaClient } from "@prisma/client";
import { AgentRunsRepo } from "./agent-runs.js";
import { getPrisma } from "./client.js";
import { DatasetsRepo } from "./datasets.js";
import { DecisionsRepo } from "./decisions.js";
import { ProjectsRepo } from "./projects.js";
import { EvaluationsRepo } from "./evaluations.js";
import { ImportsRepo } from "./imports.js";
import { JarvisDataRepo } from "./jarvis-data.js";
import { activeGatekeeperPolicy, createLearningRuntime } from "./learning.js";
import { MemoryRepo } from "./memory.js";
import { createSwarmRuntime, type SwarmRuntime } from "./swarm-runtime.js";
import { createReviewMiningRuntime } from "./reviews-runtime.js";
import { createSpendRuntime } from "./spend-runtime.js";
import { createWinnersRuntime } from "./winners-runtime.js";
import { createSellerIntelRuntime } from "./sellers-runtime.js";
import { createDirectorRuntime } from "./director-runtime.js";
import { createExpansionRuntime } from "./expansion-runtime.js";
import { createOutreachRuntime } from "./outreach-runtime.js";
import { createBrainRuntime } from "./brain-runtime.js";
import { commandPlan, squadPlan, SQUADS_POLICY, type BrainThought, type SquadFact } from "@evolvix/ops";

type Env = Record<string, string | undefined>;
const SETTING_ID = "autopilot";
/** A RUNNING cycle older than this lost its process (it no longer blocks the next one). */
const LOST_CYCLE_MS = 3 * 3_600_000;
/** A swarm mission still QUEUED/RUNNING after this long is not "in flight" any more (the sweep of missions is the swarm's). */
const LOST_MISSION_MS = 6 * 3_600_000;
/** Mejora 3 · a product whose review mining ran (well or not) is not mined again for this many days. */
const REVIEW_RETRY_DAYS = 7;
/** Scheduled task of the code agent (Claude Code, F14): documented in docs/mejora-continua.md. */
export const CODE_AGENT_CRON = "11 */6 * * *";

export interface ActionResult {
  kind: AutopilotAction["kind"] | "DECIDE" | "OUTREACH";
  target: string;
  status: "SUCCEEDED" | "FAILED";
  detail: string;
  missionId?: string;
  evaluationId?: string;
  /** Director de Proyecto · a mission or review the Director ordered for its product. */
  director?: boolean;
  /** Equipos por mercado · the country whose squad ran this mission. */
  squad?: string;
  /** El Cerebro · the key of the order that commanded this action. */
  brain?: string;
  /** Mejora 3 · the product of a MINE_REVIEWS action (to avoid retrying it every cycle). */
  productId?: string;
  runId?: string;
  proposal?: string | null;
  error?: string;
}

export interface AutopilotCycleResult {
  cycleId: string | null;
  status: "SUCCEEDED" | "PARTIAL" | "FAILED" | "SKIPPED";
  plan: AutopilotPlan;
  results: ActionResult[];
  report: ReturnType<typeof autopilotReport> | null;
}

type DelegationStats = { scoreAuc: number | null; winnersCaught: number | null; losersPassed: number };
const DECISION_TEXT = { APPROVE: "aprobar", REJECT: "descartar", HOLD: "pedir más datos" } as const;

const shortError = (e: unknown) => (e instanceof Error ? e.message : String(e)).split("\n")[0]!
  .replace(/postgres(ql)?:\/\/\S+/g, "postgresql://…").replace(/(token|key|secret)=\S+/gi, "$1=…").slice(0, 200);

export function createAutopilotRuntime(opts: {
  db?: PrismaClient; env?: Env; clock?: () => Date; notifier?: Notifier; runner?: "web" | "worker" | "cli";
  swarm?: SwarmRuntime; policy?: AutopilotPolicy; delegation?: DelegationPolicy;
} = {}) {
  const db = opts.db ?? getPrisma();
  const env = opts.env ?? process.env;
  const clock = opts.clock ?? (() => new Date());
  const runner = opts.runner ?? "worker";
  const notifier = opts.notifier ?? createNotifier(env);
  const policy = opts.policy ?? AUTOPILOT_POLICY;
  const mode: "LIVE" | "SANDBOX" = env.EVOLVIX_MODE === "LIVE" ? "LIVE" : "SANDBOX";
  const swarm = opts.swarm ?? createSwarmRuntime({ db, env, clock, runner });
  const imports = new ImportsRepo(db);
  const datasets = new DatasetsRepo(db);
  const agentRuns = new AgentRunsRepo(db);
  const evaluations = new EvaluationsRepo(db);
  const decisionsRepo = new DecisionsRepo(db);
  const projects = new ProjectsRepo(db);
  const delegation = opts.delegation ?? DELEGATION_POLICY;
  const learning = createLearningRuntime({ db, env, clock });
  const memory = new JarvisMemory(createEmbedder(env), new MemoryRepo(db));
  const winners = createWinnersRuntime({ db, env, clock });
  const sellerIntel = createSellerIntelRuntime({ db, env, clock });
  const director = createDirectorRuntime({ db, env, clock });
  const expansion = createExpansionRuntime({ db, clock });
  const spend = createSpendRuntime({ db, env, clock });
  const reviewMining = createReviewMiningRuntime({ db, env, clock });
  const brain = createBrainRuntime({ db, env, clock });

  async function setting() {
    const s = await db.autopilotSetting.findUnique({ where: { id: SETTING_ID } });
    return { paused: s?.paused ?? false, delegated: s?.delegated ?? true, themes: s?.themes.length ? s.themes : [...policy.defaultThemes], customThemes: Boolean(s?.themes.length), note: s?.note ?? null, changedAt: s?.changedAt ?? null };
  }

  async function facts(now: Date): Promise<AutopilotFacts> {
    const s = await setting();
    const day = new Date(now.getTime() - 86_400_000);
    const [running, missionAgg, lastMission, inFlight, reviewsAgg, lastReport, products, proposals, lastWinners, brandThemes] = await Promise.all([
      db.autopilotCycle.count({ where: { status: "RUNNING", startedAt: { gte: new Date(now.getTime() - LOST_CYCLE_MS) } } }),
      db.autopilotCycle.aggregate({ _sum: { missions: true } }),
      db.autopilotCycle.findFirst({ where: { missions: { gt: 0 } }, orderBy: { startedAt: "desc" }, select: { startedAt: true } }),
      db.swarmMission.count({ where: { status: { in: ["QUEUED", "RUNNING"] }, createdAt: { gte: new Date(now.getTime() - LOST_MISSION_MS) } } }),
      db.autopilotCycle.aggregate({ _sum: { reviews: true }, where: { startedAt: { gte: day } } }),
      db.autopilotCycle.findFirst({ where: { reportDate: { not: null } }, orderBy: { startedAt: "desc" }, select: { reportDate: true } }),
      db.product.findMany({
        where: { stage: { in: [...policy.activeStages] as never } },
        select: {
          id: true, name: true, stage: true,
          evaluations: { orderBy: { evaluatedAt: "desc" }, take: 1, select: { id: true, verdict: true, totalScore: true, evaluatedAt: true, input: true } },
        },
        orderBy: { name: "asc" },
      }),
      agentRuns.latestProposals(),
      db.winnersReport.findFirst({ orderBy: { reportDate: "desc" }, select: { reportDate: true } }),
      // F17 · in LIVE the brand plans' sub-niches join the rotation (in SANDBOX only the recorded niches answer)
      // the store's missing sub-niches go first: the CEO wants several sub-niches in one store (2026-12-12)
      mode === "LIVE" ? Promise.all([director.storeThemes(), winners.brandThemes()]).then(([a, b]) => [...a, ...b]) : Promise.resolve([] as string[]),
    ]);
    const evalIds = products.flatMap((p) => p.evaluations.map((e) => e.id));
    const spent = await spend.today();
    // Mejora 3 · products tried in the last REVIEW_RETRY_DAYS are not tried again every 30 min (the reason is in that cycle)
    const recent = await db.autopilotCycle.findMany({ where: { startedAt: { gte: new Date(now.getTime() - REVIEW_RETRY_DAYS * 86_400_000) } }, select: { results: true } });
    const tried = new Set(recent.flatMap((c) => ((c.results ?? []) as unknown as ActionResult[]).filter((r) => r.kind === "MINE_REVIEWS" && r.productId).map((r) => r.productId!)));
    const toMine = reviewMining.unconfigured ? [] : (await reviewMining.candidates(50)).filter((c) => !tried.has(c.productId));
    const squads = await squadFacts(now);
    // Director de Proyecto · what it commissions for its product (a failure here never stops the cycle)
    const directorOrders = await director.orders().catch(() => undefined);
    const decided = new Set((evalIds.length ? await db.decision.findMany({ where: { evaluationId: { in: evalIds } }, select: { evaluationId: true } }) : []).map((d) => d.evaluationId));
    return {
      now: now.toISOString(), mode, paused: s.paused, themes: [...new Set([...s.themes, ...brandThemes])], cycleRunning: running > 0,
      autopilotMissions: missionAgg._sum.missions ?? 0, lastMissionAt: lastMission?.startedAt.toISOString() ?? null,
      missionInFlight: inFlight > 0, reviewsLast24h: reviewsAgg._sum.reviews ?? 0, lastReportDate: lastReport?.reportDate ?? null,
      lastWinnersDate: lastWinners?.reportDate ?? null,
      spendBlocked: spent.blocked,
      reviewMining: toMine,
      squads,
      ...(directorOrders ? { director: directorOrders } : {}),
      products: products.map((p) => {
        const e = p.evaluations[0];
        return {
          productId: p.id, name: p.name, stage: p.stage, evaluationId: e?.id ?? null, verdict: e?.verdict ?? null,
          totalScore: e ? Number(e.totalScore) : null, evaluatedAt: e?.evaluatedAt.toISOString() ?? null,
          reEvaluable: Boolean(e?.input && typeof e.input === "object"), proposed: e ? proposals.has(e.id) : false, decided: e ? decided.has(e.id) : false,
        };
      }),
    };
  }

  /** Equipos por mercado · when each country's squad last went out (missions of the last 7 days) and how it ended. */
  async function squadFacts(now: Date): Promise<SquadFact[]> {
    const rows = await db.autopilotCycle.findMany({ where: { startedAt: { gte: new Date(now.getTime() - 7 * 86_400_000) } }, orderBy: { startedAt: "asc" }, select: { startedAt: true, results: true } });
    const by = new Map<string, { lastAt: string; missions: number; missionId: string | null }>();
    for (const c of rows) for (const r of (c.results ?? []) as unknown as ActionResult[]) {
      if (r.kind !== "MISSION" || !r.squad) continue; // a failed launch also counts: it is retried on its own cadence, not every cycle
      const prev = by.get(r.squad);
      by.set(r.squad, { lastAt: c.startedAt.toISOString(), missions: (prev?.missions ?? 0) + 1, missionId: r.missionId ?? null });
    }
    const ids = [...by.values()].map((v) => v.missionId).filter((x): x is string => Boolean(x));
    const missions = ids.length ? await db.swarmMission.findMany({ where: { id: { in: ids } }, select: { id: true, status: true } }) : [];
    const status = new Map(missions.map((m) => [m.id, m.status as string]));
    return SQUADS_POLICY.squads.map((s) => {
      const v = by.get(s.market);
      return { market: s.market, lastAt: v?.lastAt ?? null, missions: v?.missions ?? 0, lastMissionId: v?.missionId ?? null, lastStatus: v?.missionId ? status.get(v.missionId) ?? null : null };
    });
  }

  /** The squads' board (Configuración, Mercados, control de misión). */
  async function squads() {
    const now = clock();
    const [s, sq, inFlight, spent] = await Promise.all([
      setting(), squadFacts(now),
      db.swarmMission.count({ where: { status: { in: ["QUEUED", "RUNNING"] }, createdAt: { gte: new Date(now.getTime() - LOST_MISSION_MS) } } }),
      spend.today(),
    ]);
    return { paused: s.paused, ...squadPlan({ now: now.toISOString(), themes: s.themes, squads: sq, missionInFlight: inFlight > 0, scrapersBlocked: spent.blocked.scrapers, otherMissionThisCycle: false }) };
  }

  /** Jarvis bound to the database, with its six agents in this process (the turn waits for them). */
  async function jarvis() {
    const { jarvis: llm, agents } = createJarvisLlms(env); // throws in LIVE without model or credentials
    const gatekeeper = (await activeGatekeeperPolicy(db)).policy;
    return new JarvisCore({
      llm, agentLlm: agents, store: agentRuns, data: new JarvisDataRepo(db, imports, datasets),
      memory, clock: monotonicClock(clock), missions: null, agentDispatch: null, gatekeeper,
    });
  }

  async function execute(a: AutopilotAction, cycleId: string, i: number, core: () => Promise<JarvisCore>): Promise<ActionResult> {
    const r = await executeAction(a, cycleId, i, core);
    return a.brain ? { ...r, brain: a.brain } : r;
  }

  async function executeAction(a: AutopilotAction, cycleId: string, i: number, core: () => Promise<JarvisCore>): Promise<ActionResult> {
    try {
      if (a.kind === "MISSION") {
        const { missionId, mode: m } = await swarm.launch(a.query, a.markets?.length ? { markets: a.markets } : {});
        if (m === "created") await swarm.run(missionId); // CLI: run and wait
        return { kind: a.kind, target: a.squad ? `${a.squad} · ${a.query}` : a.query, status: "SUCCEEDED", missionId, ...(a.director ? { director: true } : {}), ...(a.squad ? { squad: a.squad } : {}), detail: `${a.director ? "Encargo del Director · " : a.squad ? `Equipo de ${a.squad} · ` : ""}${m === "queued" ? "Misión en la cola del enjambre." : "Misión desplegada."}` };
      }
      if (a.kind === "REEVALUATE") {
        const prev = await db.gatekeeperEvaluation.findUnique({ where: { id: a.evaluationId }, select: { input: true, productId: true } });
        if (!prev?.input) throw new Error("La evaluación no guarda su input.");
        const gatekeeper = (await activeGatekeeperPolicy(db)).policy;
        const input = prev.input as unknown as CandidateInput;
        const result = evaluateCandidate(input, { evaluatedAt: clock(), policy: gatekeeper });
        const saved = await evaluations.save({ input, result, productId: prev.productId, triggeredBy: `autopilot:${cycleId}`, keepStage: true });
        return { kind: a.kind, target: a.name, status: "SUCCEEDED", evaluationId: saved.id, detail: `${result.verdict} ${result.totalScore.toFixed(1)}/100 (${gatekeeper.version}).` };
      }
      if (a.kind === "MINE_REVIEWS") {
        const m = await reviewMining.mine(a.productId, `autopilot:${cycleId}`);
        if (m.status !== "EVALUATED") throw Object.assign(new Error(m.detail), { productId: a.productId });
        return { kind: a.kind, target: a.name, status: "SUCCEEDED", productId: a.productId, ...(m.evaluationId ? { evaluationId: m.evaluationId } : {}), detail: m.detail };
      }
      if (a.kind === "WINNERS") {
        // first, products with measured data in another Amazon of their customs region are evaluated there too, so the
        // Top 5 and the plans per country see them (study price + SP-API fees; a failure here never fails the Top 5)
        let expanded = "";
        try {
          const ex = await expansion.expand("GLOBAL", `autopilot:${cycleId}`);
          const ok = ex.filter((x) => x.evaluationId);
          if (ok.length) expanded = ` · Llevados a otros países: ${ok.map((x) => `${x.name} → ${x.added.map((m) => m.replace("AMAZON_", "")).join("/")}`).join("; ")}`;
        } catch (e) { expanded = ` · Otros países: no se pudo comprobar (${shortError(e)})`; }
        const w = await winners.run(`autopilot:${cycleId}`);
        const brands = w.brands.filter((b) => b.status === "PROPUESTA").length;
        // the Director de Proyecto re-plans the first investment with today's Top 5 (a failure here never fails the Top 5)
        let plan = "";
        // … and one plan per country with products evaluated on its Amazon (pure calculations, same read of the pipeline)
        try {
          const runs = await director.runAll(`autopilot:${cycleId}`);
          plan = ` · Director: ${runs[0]!.plan.status}`;
          if (runs.length > 1) plan += ` (por país: ${runs.slice(1).map((r) => `${r.market} ${r.plan.status}`).join(", ")})`;
        }
        catch (e) { plan = ` · Director: no pudo planificar (${shortError(e)})`; }
        // the Analista de vendedores refreshes its daily report (a failure here never fails the Top 5)
        try { const si = (await sellerIntel.run(`autopilot:${cycleId}`)).report.summary; plan += ` · Vendedores: ${si.sellers} (${si.newSellers} nuevos, ${si.works} les funciona)`; }
        catch (e) { plan += ` · Vendedores: no pudo analizar (${shortError(e)})`; }
        return { kind: a.kind, target: `Top 5 de ${w.reportDate}`, status: "SUCCEEDED", detail: `${w.report.picks.length} producto(s) en el Top 5 (${w.report.qualified} de ${w.report.evaluated} superan los filtros) · ${brands} marca(s) propuesta(s)${plan}${expanded}.` };
      }
      const r = await (await core()).ask({ message: policy.reviewMessage, conversationId: `conv_autopilot-${cycleId}-${i}`, focusEvaluationId: a.evaluationId });
      const p = r.proposals.find((x) => x.evaluationId === a.evaluationId) ?? r.proposals[0] ?? null;
      if (r.status !== "SUCCEEDED") throw Object.assign(new Error(r.error ?? "El turno de Jarvis falló."), { runId: r.runId });
      return {
        kind: a.kind, target: a.name, status: "SUCCEEDED", runId: r.runId, proposal: p?.type ?? null, ...(a.director ? { director: true } : {}),
        detail: `${a.director ? "Encargo del Director · " : ""}${r.delegated.length} agente(s) · ${p ? `propuesta ${p.type}` : "sin propuesta"}.`,
      };
    } catch (e) {
      const target = a.kind === "MISSION" ? a.query : a.kind === "WINNERS" ? `Top 5 de ${a.date}` : a.name;
      return { kind: a.kind, target, status: "FAILED", detail: "Falló.", ...((a.kind === "MISSION" || a.kind === "REVIEW") && a.director ? { director: true } : {}), ...(a.kind === "MISSION" && a.squad ? { squad: a.squad } : {}), error: shortError(e), ...(a.kind === "MINE_REVIEWS" ? { productId: a.productId } : {}), ...((e as { runId?: string }).runId ? { runId: (e as { runId: string }).runId } : {}) };
    }
  }

  /** One cycle. A paused autopilot or an overlapping cycle records nothing (Configuración shows why). */
  async function cycle(trigger: string): Promise<AutopilotCycleResult> {
    const startedAt = clock();
    const autopilotPlan = planAutopilotCycle(await facts(startedAt), policy);
    if (autopilotPlan.skipped) return { cycleId: null, status: "SKIPPED", plan: autopilotPlan, results: [], report: null };
    // El Cerebro thinks first: it measures the objective, finds the bottleneck and commands the cycle (a failure never stops it)
    let thought: BrainThought | null = null;
    let plan = autopilotPlan;
    try {
      thought = await brain.think(startedAt);
      plan = commandPlan(autopilotPlan, thought).plan;
    } catch (e) { plan = { ...autopilotPlan, notes: [...autopilotPlan.notes, `Cerebro: no pudo pensar (${shortError(e)}).`] }; }
    const row = await db.autopilotCycle.create({ data: { trigger, mode, status: "RUNNING", policyVersion: policy.version, plan: plan as unknown as Prisma.InputJsonValue, startedAt } });
    try {
      let core: Promise<JarvisCore> | null = null;
      const results: ActionResult[] = [];
      // sequential: missions are detached anyway, and Jarvis turns share the database and the LLM budget
      for (const [i, a] of plan.actions.entries()) results.push(await execute(a, row.id, i, () => (core ??= jarvis())));
      // the team reviewed the Director's product: it re-plans with what the team said (a veto moves it to the next candidate)
      const teamReview = results.find((r) => r.kind === "REVIEW" && r.director && r.status === "SUCCEEDED");
      if (teamReview) {
        try { teamReview.detail += ` Director: ${(await director.run(`autopilot:${row.id}:equipo`)).plan.status}.`; }
        catch (e) { teamReview.detail += ` Director: no pudo replanificar (${shortError(e)}).`; }
      }
      const ok = (k: AutopilotAction["kind"]) => results.filter((r) => r.kind === k && r.status === "SUCCEEDED" && !(k === "MISSION" && (r.director || r.squad))).length;
      // F16 · the delegated CEO decides what waited in the inbox (if the CEO delegated it)
      const decided = (await setting()).delegated ? await decide(row.id) : { plan: null, results: [] as ActionResult[] };
      results.push(...decided.results);
      // Agente de Contacto con Proveedores: writes to the factories of the Director's product and follows up (a failure never stops the cycle)
      try {
        const o = await createOutreachRuntime({ db, env, clock }).run(`autopilot:${row.id}`);
        const shortlisted = o.plan.products.reduce((n, p) => n + p.shortlist.length, 0);
        if (shortlisted || o.followUps || o.closed) results.push({
          kind: "OUTREACH", target: o.plan.products.map((p) => p.displayName).join(", ") || "Proveedores", status: "SUCCEEDED",
          detail: `${shortlisted} fábrica(s) seleccionada(s) · ${o.sent} enviada(s) · ${o.followUps} recordatorio(s) · ${o.closed} cerrada(s)${o.ready ? ` · ${o.ready} preparada(s)` : ""}${o.delivery.configured ? "" : ` · ${o.delivery.detail}`}`,
        });
      } catch (e) { results.push({ kind: "OUTREACH", target: "Proveedores", status: "FAILED", detail: "Falló.", error: shortError(e) }); }
      if (thought) {
        try { await brain.record(thought, results, row.id); }
        catch (e) { results.push({ kind: "OUTREACH", target: "Cerebro", status: "FAILED", detail: "No se pudo guardar el pensamiento.", error: shortError(e) }); }
      }
      const failed = results.filter((r) => r.status === "FAILED").length;
      const status = failed === 0 ? "SUCCEEDED" : failed < results.length ? "PARTIAL" : "FAILED";
      await db.autopilotCycle.update({
        where: { id: row.id },
        data: {
          status, results: results as unknown as Prisma.InputJsonValue, missions: ok("MISSION"), reevaluations: ok("REEVALUATE"), reviews: ok("REVIEW"),
          decisions: decided.results.filter((r) => r.status === "SUCCEEDED").length, failed, finishedAt: clock(),
          ...(decided.plan ? { plan: { ...plan, delegation: decided.plan } as unknown as Prisma.InputJsonValue } : {}),
        },
      });
      let report: AutopilotCycleResult["report"] = null;
      if (plan.dailyReport) {
        report = await dailyReport(plan.localDate);
        const sent = await notifier.notify([{ severity: "INFO", title: `Piloto automático · ${plan.localDate}`, body: report.lines.join("\n"), path: "/configuracion" }])
          .catch((e: unknown) => ({ detail: shortError(e) }));
        await db.autopilotCycle.update({ where: { id: row.id }, data: { reportDate: plan.localDate, report: { ...report, delivery: sent.detail } as unknown as Prisma.InputJsonValue } });
      }
      return { cycleId: row.id, status, plan, results, report };
    } catch (e) {
      await db.autopilotCycle.update({ where: { id: row.id }, data: { status: "FAILED", error: shortError(e), finishedAt: clock() } });
      throw e;
    }
  }

  async function delegationFacts(now: Date): Promise<DelegationFacts> {
    const f = await inboxFacts();
    const proposals = await agentRuns.latestProposals();
    const evalIds = f.proposals.map((p) => p.evaluationId);
    const verdicts = new Map((evalIds.length ? await db.gatekeeperEvaluation.findMany({ where: { id: { in: evalIds } }, select: { id: true, verdict: true } }) : []).map((e) => [e.id, e.verdict as string]));
    // the daily cap counts approvals of the local day (policy timezone of the autopilot)
    const today = localClock(now.toISOString(), policy.timezone).date;
    const recent = await db.decision.findMany({ where: { type: "APPROVE", decidedAt: { gte: new Date(now.getTime() - 2 * 86_400_000) } }, select: { decidedAt: true } });
    const approvedToday = recent.filter((d) => localClock(d.decidedAt.toISOString(), policy.timezone).date === today).length;
    // F17 gates: today's Top 5 screening (a report without `screened` predates it and counts as not run)
    const winnersRow = await db.winnersReport.findUnique({ where: { reportDate: today }, select: { picks: true } });
    const screened = (winnersRow?.picks as { screened?: Array<{ productId: string; gate: string | null }> } | null)?.screened;
    const topPicks = screened ? { date: today, screened: Object.fromEntries(screened.map((x) => [x.productId, x.gate])) } : null;
    // the heads' table (hourly): its latest round's vote per product
    const headsRow = await db.headsRound.findFirst({ orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { round: true } });
    const heads = headsRow ? Object.fromEntries(((headsRow.round as { products?: Array<{ productId: string; table: "SI" | "NO" | "DUDA"; tableReason: string }> }).products ?? []).map((x) => [x.productId, { vote: x.table, reason: x.tableReason }])) : undefined;
    const pending = f.calibrationPending ? await db.calibrationRun.findUnique({ where: { id: f.calibrationPending.id }, select: { result: true } }) : null;
    const backtest = (pending?.result as { proposal?: { backtest?: { base: DelegationStats; proposed: DelegationStats; outOfSample?: NonNullable<DelegationFacts["calibration"]>["outOfSample"] } } } | null)?.proposal?.backtest ?? null;
    const readings = await db.salesReading.findMany({
      where: { status: "READY", confirmedAt: null, tracking: { active: true } },
      orderBy: [{ readAt: "desc" }, { id: "asc" }],
      select: { id: true, trackingId: true, payload: true, tracking: { select: { marketplace: true, product: { select: { name: true } } } } },
    });
    const seen = new Set<string>();
    return {
      proposals: f.proposals.map((p) => ({ ...p, jarvisRunId: proposals.get(p.evaluationId)?.runId ?? null, verdict: verdicts.get(p.evaluationId) ?? null, rationale: p.rationale })),
      approvedToday,
      topPicks, ...(heads ? { heads } : {}),
      opportunities: f.opportunities.map((o) => ({ missionId: o.missionId, key: o.key, name: o.name, score: o.score })),
      calibration: f.calibrationPending && backtest ? { id: f.calibrationPending.id, version: f.calibrationPending.version, base: backtest.base, proposed: backtest.proposed, outOfSample: backtest.outOfSample ?? null } : null,
      // the newest unconfirmed reading of each launch
      readings: readings.filter((r) => (seen.has(r.trackingId) ? false : (seen.add(r.trackingId), true))).map((r) => ({
        readingId: r.id, product: r.tracking.product.name, marketplace: r.tracking.marketplace,
        suggestedTacos: (r.payload as unknown as LaunchReading | null)?.suggestedTacos ?? null,
      })),
    };
  }

  async function applyDecision(d: DelegatedDecision, cycleId: string): Promise<ActionResult> {
    const now = clock();
    const by = delegation.decidedBy;
    try {
      if (d.kind === "PRODUCT") {
        const { decision, productName } = await decisionsRepo.decide({ productId: d.productId, evaluationId: d.evaluationId, type: d.type, rationale: d.rationale, decidedBy: by, decidedAt: now, jarvisRunId: d.jarvisRunId });
        await memory.remember({
          kind: "DECISION", productId: d.productId, sourceKey: `decision:${decision.id}`, createdAt: now,
          content: `${now.toISOString().slice(0, 10)} · Decisión del ${by} sobre ${productName}: ${DECISION_TEXT[d.type]}. ${d.rationale}`,
          metadata: { decisionId: decision.id, evaluationId: d.evaluationId, jarvisRunId: d.jarvisRunId, cycleId },
        }).catch(() => undefined);
        return { kind: "DECIDE", target: d.name, status: "SUCCEEDED", evaluationId: d.evaluationId, proposal: d.type, detail: `${DECISION_TEXT[d.type]} · ${d.rationale}` };
      }
      if (d.kind === "POLICY") {
        const r = await learning.decide(d.runId, d.decision, `${by}: ${d.rationale}`);
        return { kind: "DECIDE", target: "Calibración de la política", status: "SUCCEEDED", proposal: d.decision, detail: `${r.status === "ACCEPTED" ? `Política ${r.version} en vigor` : "Rechazada"} · ${d.rationale}` };
      }
      if (d.kind === "OPPORTUNITY") {
        const title = `Radar · ${d.name}`;
        const project = (await projects.list()).find((p) => p.name === title) ?? (await projects.create({ name: title, marketplace: "AMAZON_US", establishedBrands: [] }));
        const od = await swarm.repo.decideOpportunity({ missionId: d.missionId, opportunityKey: d.key, action: "APPROVE", note: `${by}: ${d.rationale}`, projectId: project.id, decidedAt: now });
        await memory.remember({
          kind: "DECISION", productId: null, sourceKey: `opportunity-decision:${od.id}`, createdAt: now,
          content: `${now.toISOString().slice(0, 10)} · Decisión del ${by} sobre la oportunidad del enjambre «${d.name}»: validar. ${d.rationale}`,
          metadata: { opportunityDecisionId: od.id, missionId: d.missionId, opportunityKey: d.key, cycleId },
        }).catch(() => undefined);
        return { kind: "DECIDE", target: d.name, status: "SUCCEEDED", proposal: "VALIDATE", detail: `Nicho ${title} abierto · ${d.rationale}` };
      }
      await learning.confirmReading(d.readingId, { tacos: d.tacos });
      return { kind: "DECIDE", target: d.name, status: "SUCCEEDED", proposal: "CONFIRM", detail: d.rationale };
    } catch (e) {
      const target = d.kind === "POLICY" ? "Calibración de la política" : d.name;
      return { kind: "DECIDE", target, status: "FAILED", detail: "No se pudo decidir.", error: shortError(e) };
    }
  }

  /** F16 · one pass of the delegated CEO: pure plan over the inbox facts, then each decision recorded with its reason. */
  async function decide(cycleId: string, only?: (d: DelegatedDecision) => boolean): Promise<{ plan: DelegationPlan; results: ActionResult[] }> {
    const plan = planDelegatedDecisions(await delegationFacts(clock()), delegation);
    const results: ActionResult[] = [];
    for (const d of plan.decisions) if (!only || only(d)) results.push(await applyDecision(d, cycleId));
    return { plan, results };
  }

  async function inboxFacts(): Promise<InboxFacts> {
    const [proposals, board, approved, pending, trackings] = await Promise.all([
      agentRuns.latestProposals(),
      swarm.repo.opportunityBoard(),
      db.product.findMany({
        where: { stage: { in: ["APPROVED", "SOURCING", "COMPLIANCE", "LISTING"] }, launchTracks: { none: { active: true } } },
        select: { id: true, name: true, stage: true, decisions: { orderBy: { decidedAt: "desc" }, take: 1, select: { decidedAt: true } } },
        orderBy: { name: "asc" },
      }),
      db.calibrationRun.findFirst({ where: { status: "PROPOSED" }, orderBy: { createdAt: "desc" }, select: { id: true, proposedVersion: true, createdAt: true } }),
      db.launchTracking.findMany({
        where: { active: true },
        select: { id: true, marketplace: true, productId: true, product: { select: { name: true } }, readings: { orderBy: [{ readAt: "desc" }, { id: "desc" }], take: 1, select: { status: true, readAt: true, confirmedAt: true, currency: true, payload: true } } },
        orderBy: { createdAt: "asc" },
      }),
    ]);
    const products = await db.product.findMany({
      where: { stage: { in: [...policy.activeStages] as never } },
      select: { id: true, name: true, evaluations: { orderBy: { evaluatedAt: "desc" }, take: 1, select: { id: true, totalScore: true } } },
    });
    const evalIds = products.flatMap((p) => p.evaluations.map((e) => e.id));
    const decided = new Set((evalIds.length ? await db.decision.findMany({ where: { evaluationId: { in: evalIds } }, select: { evaluationId: true } }) : []).map((d) => d.evaluationId));
    // niches opened from swarm opportunities that still lack the Xray export (the 12-point validation needs it)
    const radarNiches = await db.researchProject.findMany({
      where: { name: { startsWith: "Radar · " }, imports: { none: { source: "HELIUM10_XRAY", status: "SUCCEEDED", supersededAt: null } } },
      orderBy: { createdAt: "asc" }, select: { id: true, name: true, createdAt: true },
    });
    return {
      nichesAwaitingData: radarNiches.map((n) => ({ projectId: n.id, name: n.name, at: n.createdAt.toISOString() })),
      proposals: products.flatMap((p) => {
        const e = p.evaluations[0];
        const pr = e && !decided.has(e.id) ? proposals.get(e.id) : undefined;
        return pr ? [{ productId: p.id, name: p.name, evaluationId: e!.id, type: pr.type, rationale: pr.rationale, score: Number(e!.totalScore), at: pr.proposedAt.toISOString() }] : [];
      }),
      opportunities: board.filter((c) => c.proposal?.action === ("VALIDATE" as JarvisReview["proposals"][number]["action"]) && !c.decision)
        .map((c) => ({ missionId: c.missionId, key: c.opportunity.key, name: c.opportunity.name, score: c.opportunity.score, at: c.missionAt })),
      approved: approved.map((p) => ({ productId: p.id, name: p.name, stage: p.stage, at: p.decisions[0]?.decidedAt.toISOString() ?? null })),
      calibrationPending: pending ? { id: pending.id, version: pending.proposedVersion, at: pending.createdAt.toISOString() } : null,
      awaitingTacos: trackings.flatMap((t) => {
        const r = t.readings[0];
        return r && r.status === "READY" && !r.confirmedAt ? [{ trackingId: t.id, product: t.product.name, marketplace: t.marketplace, at: r.readAt.toISOString() }] : [];
      }),
      // mejora 6 · the latest reading's stock plan says it is time to reorder: paying the supplier is the CEO's
      reorders: trackings.flatMap((t) => {
        const r = t.readings[0];
        const inv = (r?.payload as { inventory?: InventoryPlan | null } | null)?.inventory;
        if (!r || !inv || (inv.status !== "REORDER_NOW" && inv.status !== "STOCKOUT_RISK")) return [];
        return [{ trackingId: t.id, productId: t.productId, product: t.product.name, marketplace: t.marketplace, status: inv.status, units: inv.suggestedOrder?.units ?? null,
          cashTotal: inv.suggestedOrder?.cashTotal ?? null, depositAtOrder: inv.suggestedOrder?.depositAtOrder ?? null, currency: inv.suggestedOrder?.currency ?? r.currency, detail: inv.detail, at: r.readAt.toISOString() }];
      }),
    };
  }

  const inbox = async () => ceoInbox(await inboxFacts());

  async function dailyReport(date: string) {
    const since = new Date(clock().getTime() - 86_400_000);
    const cycles = await db.autopilotCycle.findMany({ where: { startedAt: { gte: since }, status: { not: "RUNNING" } }, orderBy: { startedAt: "asc" } });
    const report = autopilotReport(date, cycles.map((c) => ({ status: c.status, startedAt: c.startedAt.toISOString(), missions: c.missions, reevaluations: c.reevaluations, reviews: c.reviews, failed: c.failed })), await inbox());
    // F17 · the day's Top 5 and brand plans go in the same report
    const w = await db.winnersReport.findUnique({ where: { reportDate: date }, select: { stats: true } });
    const lines = (w?.stats as { lines?: string[] } | null)?.lines ?? [];
    return lines.length ? { ...report, lines: [...report.lines, "", ...lines] } : report;
  }

  /** The CEO's switch (and the themes). Pausing stops the cycles only: read-only jobs and the auditor keep running. */
  async function configure(input: { paused?: boolean; delegated?: boolean; themes?: string[]; note?: string | null }) {
    const themes = input.themes?.map((t) => t.trim()).filter(Boolean).slice(0, 12);
    if (themes && themes.some((t) => t.length > 200)) throw new Error("Cada tema admite como mucho 200 caracteres.");
    const data = {
      ...(input.paused !== undefined ? { paused: input.paused, changedAt: clock() } : {}),
      ...(input.delegated !== undefined ? { delegated: input.delegated, changedAt: clock() } : {}),
      ...(themes ? { themes } : {}),
      ...(input.note !== undefined ? { note: input.note?.trim() || null } : {}),
    };
    return db.autopilotSetting.upsert({ where: { id: SETTING_ID }, create: { id: SETTING_ID, themes: themes ?? [], ...data }, update: data });
  }

  /** Configuración: the switch, the plan the next cycle would run, the last cycles, the CEO inbox and every automatic task. */
  async function overview() {
    const now = clock();
    const [s, f, cycles, items, lastOps, lastImprovement, delegatedDecisions, lastWinners] = await Promise.all([
      setting(), facts(now),
      db.autopilotCycle.findMany({ orderBy: { startedAt: "desc" }, take: 10 }),
      inbox(),
      db.opsRun.findMany({ orderBy: { startedAt: "desc" }, distinct: ["kind"], select: { kind: true, status: true, startedAt: true } }),
      db.improvementRun.findFirst({ orderBy: { startedAt: "desc" }, select: { status: true, startedAt: true } }),
      delegatedLog(),
      db.winnersReport.findFirst({ orderBy: { updatedAt: "desc" }, select: { updatedAt: true } }),
    ]);
    const lastDelegation = (cycles.find((c) => (c.plan as { delegation?: DelegationPlan } | null)?.delegation)?.plan as { delegation?: DelegationPlan } | undefined)?.delegation ?? null;
    const next = planAutopilotCycle({ ...f, cycleRunning: false }, policy);
    const lastCycle = cycles[0] ?? null;
    const tasks = automationCatalog({ autopilot: policy, improveEveryMinutes: IMPROVEMENT_POLICY.everyMinutes, sweepEveryMinutes: OPS_POLICY.agents.sweepEveryMinutes, codeAgentCron: CODE_AGENT_CRON })
      .map((t) => {
        const last = t.record === "AUTOPILOT" ? (lastCycle ? { status: lastCycle.status, at: lastCycle.startedAt.toISOString() } : null)
          : t.record === "IMPROVEMENT" ? (lastImprovement ? { status: lastImprovement.status, at: lastImprovement.startedAt.toISOString() } : null)
          : t.record === "WINNERS" ? (lastWinners ? { status: "SUCCEEDED", at: lastWinners.updatedAt.toISOString() } : null)
          : t.record === "OPS" ? ((r) => (r ? { status: r.status, at: r.startedAt.toISOString() } : null))(lastOps.find((o) => o.kind === t.opsKind))
          : null;
        return { ...t, last, paused: t.pausable && s.paused };
      });
    const report = cycles.find((c) => c.report)?.report as (ReturnType<typeof autopilotReport> & { delivery?: string }) | undefined;
    return { policy, delegation, mode, setting: s, next, cycles, inbox: items, delegatedDecisions, deferred: lastDelegation?.deferred ?? [], tasks, report: report ?? null, worker: Boolean(env.REDIS_URL) };
  }

  /** Decisions taken by the delegated CEO (Configuración: what was decided, why, and the way back). */
  async function delegatedLog(limit = 30) {
    const [products, opportunities, policies, cycles] = await Promise.all([
      db.decision.findMany({ where: { decidedBy: delegation.decidedBy }, orderBy: [{ decidedAt: "desc" }, { id: "desc" }], take: limit, include: { product: { select: { id: true, name: true, stage: true } } } }),
      db.opportunityDecision.findMany({ where: { note: { startsWith: delegation.decidedBy } }, orderBy: { decidedAt: "desc" }, take: limit, include: { project: { select: { id: true, name: true } } } }),
      db.calibrationRun.findMany({ where: { decisionNote: { startsWith: delegation.decidedBy } }, orderBy: { decidedAt: "desc" }, take: 5, select: { id: true, status: true, proposedVersion: true, decidedAt: true, decisionNote: true } }),
      db.autopilotCycle.findMany({ where: { decisions: { gt: 0 } }, orderBy: { startedAt: "desc" }, take: 20, select: { id: true, startedAt: true, results: true } }),
    ]);
    // launch results confirmed with the Amazon Ads TACoS live only in the cycle that confirmed them
    const results = cycles.flatMap((c) => ((c.results ?? []) as unknown as ActionResult[])
      .filter((r) => r.kind === "DECIDE" && r.proposal === "CONFIRM" && r.status === "SUCCEEDED")
      .map((r, i) => ({ key: `result:${c.id}:${i}`, kind: "RESULT" as const, at: (c.startedAt).toISOString(), title: `${r.target}: resultado confirmado`, detail: r.detail, href: "/aprendizaje", decisionId: null, productId: null, stageNow: null, stageBefore: null })));
    return [
      ...products.map((d) => ({ key: `product:${d.id}`, kind: "PRODUCT" as const, at: d.decidedAt.toISOString(), title: `${d.product?.name ?? d.productId}: ${DECISION_TEXT[d.type as "APPROVE" | "REJECT" | "HOLD"]}`, detail: d.rationale, href: `/productos/${d.productId}`, decisionId: d.id, productId: d.productId, stageNow: (d.product?.stage ?? null) as string | null, stageBefore: d.stageBefore as string | null })),
      ...opportunities.map((d) => ({ key: `opportunity:${d.id}`, kind: "OPPORTUNITY" as const, at: d.decidedAt.toISOString(), title: `${d.name}: validar`, detail: (d.note ?? "").replace(`${delegation.decidedBy}: `, ""), href: d.project ? `/nichos/${d.project.id}` : "/jarvis", decisionId: null, productId: null, stageNow: null, stageBefore: null })),
      ...results,
      ...policies.map((r) => ({ key: `policy:${r.id}`, kind: "POLICY" as const, at: (r.decidedAt ?? new Date(0)).toISOString(), title: `Calibración ${r.proposedVersion ?? ""}: ${r.status === "ACCEPTED" ? "aceptada" : "rechazada"}`, detail: (r.decisionNote ?? "").replace(`${delegation.decidedBy}: `, ""), href: "/aprendizaje", decisionId: null, productId: null, stageNow: null, stageBefore: null })),
    ].sort((a, b) => b.at.localeCompare(a.at) || a.key.localeCompare(b.key)).slice(0, limit);
  }

  /**
   * Undo a product decision of the delegated CEO: the product goes back to the stage it had before (the decision
   * stays in the history, with a new decision that records the revert).
   */
  async function revertDecision(decisionId: string) {
    const d = await db.decision.findUnique({ where: { id: decisionId } });
    if (!d || !d.productId || d.decidedBy !== delegation.decidedBy) throw new Error("Solo se deshacen decisiones del CEO delegado.");
    const productId = d.productId;
    const now = clock();
    await db.$transaction([
      db.product.update({ where: { id: productId }, data: { stage: d.stageBefore ?? "REVIEW" } }),
      db.decision.create({ data: { productId, evaluationId: d.evaluationId, type: "HOLD", rationale: `Deshecha la decisión ${d.id} del CEO delegado (${d.type}).`, decidedBy: "CEO", decidedAt: now, jarvisRunId: d.jarvisRunId, stageBefore: d.stageAfter, stageAfter: d.stageBefore ?? "REVIEW" } }),
    ]);
    return { productId };
  }

  /** Navigation counter: decisions waiting for the CEO. */
  const notice = async () => (await inbox()).length;

  return { facts: () => facts(clock()), squads, cycle, decide, delegatedLog, revertDecision, delegationFacts: () => delegationFacts(clock()), configure, overview, inbox, dailyReport, notice, setting, policy };
}

export type AutopilotRuntime = ReturnType<typeof createAutopilotRuntime>;
