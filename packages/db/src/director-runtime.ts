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
import { evaluatePortfolio, MARKETPLACES, type CandidateInput } from "@evolvix/gatekeeper";
import {
  AUTOPILOT_POLICY, DIRECTOR_POLICY, MARKET_SPACES, marketSpace, marketTarget, marketplaceLabel, type MarketKey, STORE_POLICY, storePlan, storeLines, creativeStudio, type CreativeStudio, directorLines, nicheDossier, type Dossier, type XrayRow, directorOrders, directorPlan, directorTeam, localClock, teamVerdict,
  type DirectorBudget, type DirectorCandidate, type DirectorOrders, type DirectorPlan, type DirectorPolicy, type TeamFacts, type TeamProposal, type TeamVerdict,
} from "@evolvix/ops";
import { ORG } from "@evolvix/intelligence";
import { createMarketplaceGateway } from "@evolvix/marketplaces";
import type { BrandProposal } from "@evolvix/ops";
import type { GatekeeperResult, MarketplaceId } from "@evolvix/gatekeeper";
import type { Prisma, PrismaClient } from "@prisma/client";
import { getPrisma } from "./client.js";
import { activeGatekeeperPolicy } from "./learning.js";
import { AgentRunsRepo } from "./agent-runs.js";
import { PortfolioRepo } from "./portfolio.js";

const DEPARTMENT_AGENTS = ["HUNTER", "SOURCING", "CFO", "COMPLIANCE", "LISTING", "MEDIA_BUYER"] as const;
type Brief = { managerKey: string; evaluationId: string; recommendation: string; headline: string };

type Env = Record<string, string | undefined>;

export interface DirectorRun { id: string; plan: DirectorPlan; lines: string[]; market: MarketKey; target: string | null }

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

  /**
   * The budget of the last plan of the market (the CEO's choice), else the last global one, else the policy's default. In a
   * country the store sells only on that country's marketplaces, its Amazon first (it receives the stock).
   */
  async function currentBudget(market: MarketKey = "GLOBAL"): Promise<DirectorBudget> {
    const pick = { productEur: true, ppcCapEur: true, includeLaunchExtras: true, plan: true } as const;
    const last = (market !== "GLOBAL" ? await db.directorPlan.findFirst({ where: { market }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: pick }) : null)
      ?? await db.directorPlan.findFirst({ where: { market: "GLOBAL" }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: pick });
    const saved = (last?.plan as { budget?: DirectorBudget } | undefined)?.budget;
    const store = { marketplaces: saved?.marketplaces?.length ? saved.marketplaces : [...STORE_POLICY.defaultMarketplaces], niche: saved?.niche ?? null, maxLossEur: saved?.maxLossEur ?? null };
    return last
      ? { productEur: last.productEur, ppcCapEur: last.ppcCapEur, includeLaunchExtras: last.includeLaunchExtras, ...store }
      : { productEur: policy.budget.productEur, ppcCapEur: null, includeLaunchExtras: true, ...store };
  }

  /** Everything the plans read, computed once (the pipeline stressed with the policy in force, the team, today's Top 5). */
  async function gather(now: Date) {
    const date = localClock(now.toISOString(), AUTOPILOT_POLICY.timezone).date;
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

    // the risk control counts the supplier quotes on file (the latest paste per product is the active one)
    const quoteSets = ids.length ? await db.productDataset.findMany({ where: { productId: { in: ids }, kind: "SUPPLIER_QUOTES" }, orderBy: { createdAt: "desc" }, select: { productId: true, rowCount: true } }) : [];
    const supplierQuotes: Record<string, number> = {};
    for (const q of quoteSets) if (!(q.productId in supplierQuotes)) supplierQuotes[q.productId] = q.rowCount;
    // what the heads' table reads besides the Director's facts (metric sub-scores, knockouts, economics, the briefs to Jarvis)
    const heads = new Map(entries.map((e) => [e.candidateId, {
      marketplace: e.primaryMarketplace as string, knockouts: e.base.knockouts, metricScores: e.metricScores, netMargin: e.base.netMargin, roi: e.base.roi,
      briefs: evals.has(e.candidateId) ? said(evals.get(e.candidateId)!.id).briefs : [],
    }]));
    return { date, gatekeeper, candidates, priceBias, supplierQuotes, heads };
  }
  type Gathered = Awaited<ReturnType<typeof gather>>;

  /**
   * Which candidates a market plans and on which marketplace. Global: every candidate, the policy's target (the CEO sells in
   * the USA). A country: only the products evaluated on its Amazon (the stock is imported for that marketplace).
   */
  function scope(g: Gathered, market: MarketKey) {
    const space = marketSpace(market) ?? marketSpace("GLOBAL")!;
    const target = marketTarget(space, g.candidates.map((c) => c.input.markets.map((m) => m.marketplace)));
    const candidates = target ? g.candidates.filter((c) => c.input.markets.some((m) => m.marketplace === target)) : g.candidates;
    return { space, target, candidates };
  }

  async function planFor(g: Gathered, now: Date, trigger: string, market: MarketKey, budget?: Partial<DirectorBudget>, createdBy?: string): Promise<DirectorRun> {
    const { space, target, candidates } = scope(g, market);
    const saved = await currentBudget(market);
    const b = { ...saved, ...budget };
    if (!(b.productEur > 0) || b.productEur > 10_000_000) throw new Error("El presupuesto de producto debe estar entre 1 € y 10.000.000 €.");
    if (b.ppcCapEur !== null && !(b.ppcCapEur >= 0)) throw new Error("El tope de PPC no puede ser negativo.");
    if (b.maxLossEur !== null && b.maxLossEur !== undefined && !(b.maxLossEur >= 0)) throw new Error("La pérdida máxima aceptable no puede ser negativa.");
    const unknown = (b.marketplaces ?? []).filter((m) => !(MARKETPLACES as readonly string[]).includes(m));
    if (unknown.length) throw new Error(`Marketplace desconocido: ${unknown.join(", ")}.`);
    if (target) {
      // a country store sells only on that country's marketplaces; its Amazon receives the stock unless the CEO chose another lead there
      const own = (b.marketplaces ?? []).filter((m) => space.marketplaces.includes(m));
      b.marketplaces = own.length ? own : [target];
    }
    const dp: DirectorPolicy = target ? { ...policy, targetMarketplace: target as MarketplaceId } : policy;
    const input = { date: g.date, budget: b, candidates, receivingDays: g.gatekeeper.leadTime.receivingDays, priceBias: g.priceBias, supplierQuotes: g.supplierQuotes };
    const plan = directorPlan(input, dp);
    if (target && !candidates.length) plan.headline = `Ningún producto evaluado en ${marketplaceLabel(target)}: evalúa un nicho de ${space.name} (formulario del nicho, «Otros mercados») para planificar aquí.`;
    // the store: the same budget spread over several sub-niches of one niche, in the marketplaces the CEO chose
    plan.store = storePlan({ ...input, settings: { marketplaces: (b.marketplaces ?? []) as MarketplaceId[], niche: b.niche ?? null } }, STORE_POLICY, dp);
    const row = await db.directorPlan.create({
      data: {
        planDate: g.date, trigger, mode, policyVersion: policy.version, gatekeeperPolicyVersion: g.gatekeeper.version, status: plan.status,
        productEur: b.productEur, ppcCapEur: b.ppcCapEur, includeLaunchExtras: b.includeLaunchExtras, productId: plan.chosen?.productId ?? null,
        plan: plan as unknown as Prisma.InputJsonValue, createdBy: createdBy ?? null, market: space.key, createdAt: now,
      },
    });
    return { id: row.id, plan, lines: [...directorLines(plan), ...storeLines(plan.store)], market: space.key, target };
  }

  async function run(trigger: string, budget?: Partial<DirectorBudget>, createdBy?: string, market: MarketKey = "GLOBAL"): Promise<DirectorRun> {
    const now = clock();
    return planFor(await gather(now), now, trigger, market, budget, createdBy);
  }

  /**
   * The global plan and one per country with products evaluated on its Amazon, from one read of the pipeline (pure
   * calculations: the team's reviews and missions stay on the global plan, within the autopilot's caps).
   */
  async function runAll(trigger: string): Promise<DirectorRun[]> {
    const now = clock();
    const g = await gather(now);
    const out = [await planFor(g, now, trigger, "GLOBAL")];
    for (const s of MARKET_SPACES) {
      if (s.key === "GLOBAL" || !scope(g, s.key).candidates.length) continue;
      out.push(await planFor(g, now, trigger, s.key));
    }
    return out;
  }

  async function latest(market: MarketKey = "GLOBAL") {
    const row = await db.directorPlan.findFirst({ where: { market }, orderBy: [{ createdAt: "desc" }, { id: "desc" }] });
    return row ? read(row) : null;
  }

  /** The scouts' missions for the store's missing sub-niches (latest plan). */
  async function storeThemes(): Promise<string[]> {
    return (await latest())?.plan.store?.missions ?? [];
  }

  async function history(limit = 10, market: MarketKey = "GLOBAL") {
    const rows = await db.directorPlan.findMany({ where: { market }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: limit });
    return rows.map(read);
  }

  function read(row: { id: string; market: string; planDate: string; trigger: string; mode: string; policyVersion: string; gatekeeperPolicyVersion: string; status: string; plan: unknown; createdBy: string | null; createdAt: Date }) {
    return {
      id: row.id, market: row.market as MarketKey, planDate: row.planDate, trigger: row.trigger, mode: row.mode, policyVersion: row.policyVersion,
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
  async function chosenNow(market: MarketKey = "GLOBAL") {
    const last = await latest(market);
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
  /**
   * The creative studio (Head of Marketing + Head of Design) of the latest plan's chosen product: its latest evaluation input
   * and the brand the Brand Architect put it in. Pure computation over what is stored; read only.
   */
  async function studio(market: MarketKey = "GLOBAL"): Promise<{ planId: string; studio: CreativeStudio } | null> {
    const last = await latest(market);
    const chosen = last?.plan.chosen;
    if (!last || !chosen) return null;
    const [evaluation, brandsRow] = await Promise.all([
      db.gatekeeperEvaluation.findFirst({ where: { productId: chosen.productId }, orderBy: [{ evaluatedAt: "desc" }, { id: "desc" }], select: { input: true } }),
      db.winnersReport.findFirst({ orderBy: { reportDate: "desc" }, select: { brands: true } }),
    ]);
    if (!evaluation?.input) return null;
    const brands = (brandsRow?.brands ?? []) as Array<{ codename: string; status: string; products: Array<{ productId: string }> }>;
    const brand = brands.find((b) => b.products.some((p) => p.productId === chosen.productId)) ?? null;
    return { planId: last.id, studio: creativeStudio({ candidate: evaluation.input as unknown as CandidateInput, plan: chosen, brand: brand ? { codename: brand.codename, status: brand.status } : null }) };
  }

  async function team(market: MarketKey = "GLOBAL") {
    const now = clock();
    const chosen = await chosenNow(market);
    const last = await latest(market);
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
    // the autopilot runs the orders of the global plan only (AI and scraper budget); a country plan shows what the team already did
    const ord: DirectorOrders = !chosen ? { review: null, mission: null, notes: [] }
      : market === "GLOBAL" ? await orders()
      : { review: null, mission: null, notes: ["Los encargos del piloto (revisiones del equipo y misiones de los scouts) siguen el plan global; aquí se ve lo que el equipo ya hizo con este producto."] };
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
    const st = chosen && last?.plan.chosen?.productId === chosen.productId ? await studio(market).catch(() => null) : null;
    if (st) facts.studio = { departments: st.studio.departments };
    if (chosen) {
      const threads = await db.supplierThread.findMany({ where: { productId: chosen.productId }, select: { status: true, updatedAt: true } });
      facts.outreach = {
        shortlisted: threads.length, sent: threads.filter((t) => t.status !== "READY").length,
        replied: threads.filter((t) => t.status === "REPLIED" || t.status === "QUOTED").length, quoted: threads.filter((t) => t.status === "QUOTED").length,
        at: threads.length ? new Date(Math.max(...threads.map((t) => t.updatedAt.getTime()))).toISOString() : null,
      };
    }
    return directorTeam(facts);
  }

  /**
   * The niche dossier of the latest plan's chosen product (`nicheDossier`): its photos (latest market study), its latest
   * evaluation, the niche's active Xray, the competitors' photos (SP-API catalog, one call per ASIN, never invented: an ASIN
   * without a photo says so) and the Brand Architect's latest brands. Read only.
   */
  async function dossier(market: MarketKey = "GLOBAL"): Promise<{ planId: string; dossier: Dossier } | null> {
    const last = await latest(market);
    const chosen = last?.plan.chosen;
    if (!last || !chosen) return null;
    const pid = chosen.productId;
    const [product, study, evaluation, listing, brandsRow] = await Promise.all([
      db.product.findUnique({ where: { id: pid }, select: { id: true, name: true, category: true, projectId: true, referenceAsin: true, project: { select: { id: true, name: true } } } }),
      db.marketStudy.findFirst({ where: { productId: pid }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { asin: true, images: true, createdAt: true } }),
      db.gatekeeperEvaluation.findFirst({ where: { productId: pid }, orderBy: [{ evaluatedAt: "desc" }, { id: "desc" }], select: { id: true, evaluatedAt: true, input: true, result: true } }),
      db.marketListing.findFirst({ where: { productId: pid, marketplace: chosen.marketplace as never, externalId: { not: null } }, select: { externalId: true } }),
      db.winnersReport.findFirst({ orderBy: { reportDate: "desc" }, select: { reportDate: true, brands: true } }),
    ]);
    const xrayImport = product?.projectId ? await db.dataImport.findFirst({
      where: { projectId: product.projectId, source: "HELIUM10_XRAY", supersededAt: null, status: "SUCCEEDED" }, orderBy: { startedAt: "desc" },
      select: { fileName: true, startedAt: true, rows: { where: { valid: true }, orderBy: { line: "asc" }, select: { data: true } } },
    }) : null;
    const rows: XrayRow[] = (xrayImport?.rows ?? []).map((r) => r.data as unknown as XrayRow).filter((r) => r && typeof r.asin === "string" && typeof r.monthlyRevenue === "number");
    const images = ((study?.images ?? []) as Array<{ url: string; variant: string }>).filter((i) => i && typeof i.url === "string");

    // competitors' photos: the organic top of the Xray by revenue, catalog only (the same rule as the dossier's table)
    const competitorImages: Record<string, string | null> = {};
    const reasons = new Set<string>();
    const asins = [...new Set(rows.filter((r) => !r.sponsored).sort((a, b) => b.monthlyRevenue - a.monthlyRevenue || a.asin.localeCompare(b.asin)).map((r) => r.asin))].slice(0, 10);
    const amazonMp = (chosen.marketplace.startsWith("AMAZON_") ? chosen.marketplace : "AMAZON_US") as MarketplaceId;
    if (asins.length) {
      const { gateway } = createMarketplaceGateway(env, { clock });
      const got = await Promise.all(asins.map(async (a) => [a, await gateway.catalogImages(a, amazonMp)] as const));
      for (const [a, g] of got) {
        competitorImages[a] = g.images.find((i) => i.variant === "MAIN")?.url ?? g.images[0]?.url ?? null;
        if (!competitorImages[a]) reasons.add(g.error ?? "sin fotos en el catálogo");
      }
    }
    const withPhoto = Object.values(competitorImages).filter(Boolean).length;
    const competitorImagesNote = !asins.length ? "sin Xray: no hay competidores que mostrar"
      : `SP-API Catalog · ${amazonMp}: ${withPhoto} de ${asins.length} con foto` + (reasons.size ? ` (el resto: ${[...reasons].map((r) => r.split("\n")[0]!.slice(0, 120)).join("; ")})` : "")
        + (mode === "SANDBOX" ? " · SANDBOX: solo los ASIN grabados tienen foto" : "");

    const result = evaluation?.result as GatekeeperResult | undefined;
    const d = nicheDossier({
      plan: last.plan,
      product: {
        productId: pid, name: product?.name ?? chosen.name, category: product?.category ?? chosen.category,
        niche: product?.project ? { projectId: product.project.id, name: product.project.name } : null,
        asin: study?.asin ?? product?.referenceAsin ?? listing?.externalId ?? null,
        images,
        imagesSource: images.length ? `SP-API Catalog (estudio de mercado del ${study!.createdAt.toISOString().slice(0, 10)}, ASIN ${study!.asin})` : "sin fotos: vincula el ASIN de referencia en /productos y lanza el estudio de mercado",
      },
      evaluation: evaluation && result ? { id: evaluation.id, evaluatedAt: evaluation.evaluatedAt.toISOString(), totalScore: result.totalScore, verdict: result.verdict, metrics: result.metrics } : null,
      candidate: (evaluation?.input as never) ?? null,
      xray: xrayImport ? { rows, importedAt: xrayImport.startedAt.toISOString(), fileName: xrayImport.fileName ?? "export de Xray" } : null,
      competitorImages, competitorImagesNote,
      brands: brandsRow ? { date: brandsRow.reportDate, proposals: (brandsRow.brands ?? []) as unknown as BrandProposal[] } : null,
      mode,
    });
    return { planId: last.id, dossier: d };
  }

  /** The pipeline as the Director reads it, for the heads' table (no plan is computed or stored). */
  async function facts() { return gather(clock()); }

  return { facts, run, runAll, latest, history, storeThemes, currentBudget, orders, team, dossier, studio, policy };
}

export type DirectorRuntime = ReturnType<typeof createDirectorRuntime>;
