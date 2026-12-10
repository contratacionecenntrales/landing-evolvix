import { departmentAgentSchema, type AgentReport, type DepartmentAgent } from "@evolvix/agents";
import { evaluatePortfolio, PORTFOLIO_POLICY, type CandidateInput, type GatekeeperPolicy } from "@evolvix/gatekeeper";
import { z } from "zod";
import { buildBriefing, STAGE_LABEL } from "./briefing.js";
import { summarizeEvaluation, type JarvisData, type PipelineStage, type ProjectSnapshot } from "./data.js";
import { matchProducts } from "./intent.js";
import { MEMORY_KINDS, type JarvisMemory, type MemoryHit } from "./memory.js";
import type { JarvisPolicy } from "./policy.js";
import type { DecisionProposal, DelegatedOutcome } from "./proposals.js";
import type { ProductBrief } from "@evolvix/intelligence";
import { managerOf, productBriefs, type MissionPort } from "./supply.js";

export interface Focus { evaluationId: string; productId: string; name: string }

export interface DelegateTask { agent: DepartmentAgent; objective: string; evaluationId: string }
export interface DelegatedReport extends DelegatedOutcome {
  evaluationId: string;
  confidence: number | null;
  report: AgentReport | null;
  error: string | null;
  consultations: Array<{ agent: DepartmentAgent; runId: string; recommendation: string | null }>;
}

export interface JarvisToolEnv {
  data: JarvisData;
  memory: JarvisMemory;
  asOf: Date;
  runId: string;
  policy: JarvisPolicy;
  gatekeeper: GatekeeperPolicy;
  focus: Focus | null;
  /** Runs department agents in parallel as children of the Jarvis run (provided by JarvisCore). */
  delegate(tasks: DelegateTask[]): Promise<DelegatedReport[]>;
  /** Swarm port: launch market-intelligence missions and read their outcome (absent → tools fail explicitly). */
  missions?: MissionPort | null;
  /** Turn-scoped collectors (persisted in the Jarvis run output). */
  proposals: DecisionProposal[];
  delegated: DelegatedReport[];
  memoriesUsed: MemoryHit[];
  /** Product briefs of the level-2 Managers (Product & Supply, Growth & Launch) produced in this turn. */
  briefs: ProductBrief[];
  /** Missions launched in this turn. */
  launched: Array<{ missionId: string; query: string; mode: string; niche: string; keywords: string[]; markets: string[] }>;
}

export class JarvisToolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "JarvisToolError";
  }
}

export interface JarvisTool<S extends z.ZodType = z.ZodType, O = unknown> {
  name: string;
  description: string;
  input: S;
  run(input: z.infer<S>, env: JarvisToolEnv): Promise<O>;
}
const tool = <S extends z.ZodType, O>(t: JarvisTool<S, O>) => t;

const STAGES = ["DISCOVERED", "SCREENING", "REVIEW", "APPROVED", "SOURCING", "COMPLIANCE", "LISTING", "LAUNCHED", "REJECTED", "ARCHIVED"] as const;

export const pipelineOverview = tool({
  name: "pipeline_overview",
  description: "Estado del pipeline de productos: recuento por fase y, por producto, su última evaluación del Gatekeeper (puntuación, veredicto, margen y ROI del marketplace principal) y la última decisión del CEO. Úsala para preguntas de estado, cartera o prioridades.",
  input: z.object({ stage: z.enum(STAGES).optional().describe("Filtra por fase del pipeline.") }),
  async run({ stage }, env) {
    const all = await env.data.pipeline();
    const counts: Partial<Record<PipelineStage, number>> = {};
    for (const p of all) counts[p.stage] = (counts[p.stage] ?? 0) + 1;
    const rows = all.filter((p) => !stage || p.stage === stage).slice(0, 30).map((p) => ({
      productId: p.productId, name: p.name, stage: p.stage, stageLabel: STAGE_LABEL[p.stage], niche: p.projectName,
      evaluationId: p.latest?.evaluationId ?? null, score: p.latest?.totalScore ?? null, verdict: p.latest?.verdict ?? null,
      netMargin: p.latest?.primary?.netMargin ?? null, roi: p.latest?.primary?.roi ?? null,
      lastDecision: p.lastDecision ? { type: p.lastDecision.type, decidedAt: p.lastDecision.decidedAt } : null,
    }));
    return { total: all.length, counts, products: rows };
  },
});

export const findProducts = tool({
  name: "find_products",
  description: "Busca productos del pipeline por nombre o nicho (admite español/inglés por raíz de palabra). Devuelve coincidencias con su evaluación más reciente. Úsala cuando el CEO nombra un producto y no hay producto en foco.",
  input: z.object({ query: z.string().min(2).max(300), limit: z.number().int().min(1).max(10).optional() }),
  async run({ query, limit }, env) {
    const all = await env.data.pipeline();
    const matches = matchProducts(query, all.map((p) => ({ productId: p.productId, name: p.name, projectName: p.projectName, evaluatedAt: p.latest?.evaluatedAt ?? null })), env.policy);
    const byId = new Map(all.map((p) => [p.productId, p]));
    return {
      matches: matches.slice(0, limit ?? 5).map((m) => {
        const p = byId.get(m.productId)!;
        return { productId: m.productId, name: m.name, match: m.score, stage: p.stage, evaluationId: p.latest?.evaluationId ?? null, score: p.latest?.totalScore ?? null, verdict: p.latest?.verdict ?? null };
      }),
    };
  },
});

export const getEvaluation = tool({
  name: "get_evaluation",
  description: "Detalle auditable de una evaluación del 12-Point Gatekeeper: puntuación, veredicto y motivos, knockouts, alertas, métricas con puntos, unit economics por marketplace, compliance y datos que faltan.",
  input: z.object({ evaluationId: z.string().min(1) }),
  async run({ evaluationId }, env) {
    const e = await env.data.evaluation(evaluationId);
    if (!e) throw new JarvisToolError(`Evaluación ${evaluationId} no encontrada.`);
    const r = e.result;
    return {
      productId: e.productId, name: e.name, stage: e.stage,
      summary: summarizeEvaluation(evaluationId, r, e.primaryMarketplace),
      metrics: r.metrics.map((m) => ({ id: m.id, label: m.label, points: m.points, weight: m.weight, dataComplete: m.dataComplete })),
      unitEconomics: Object.values(r.unitEconomics).map((u) => ({
        marketplace: u.marketplace, currency: u.currency, complete: u.complete, sellingPrice: u.grossPrice, netRevenue: u.netRevenue,
        landedCost: u.landed.total, totalCosts: u.totalCosts, netProfit: u.netProfit, netMargin: u.netMargin, roi: u.roi,
      })),
      compliance: r.compliance.map((c) => ({ code: c.code, title: c.title, status: c.status })),
    };
  },
});

export const searchMemory = tool({
  name: "search_memory",
  description: "Búsqueda semántica en la memoria ejecutiva de Evolvix: decisiones del CEO, criterios de riesgo y márgenes objetivo, notas de producto/proveedor, insights y conclusiones de conversaciones anteriores. Úsala antes de recomendar, para respetar lo ya decidido.",
  input: z.object({
    query: z.string().min(2).max(500),
    kinds: z.array(z.enum(MEMORY_KINDS)).optional(),
    productId: z.string().optional().describe("Limita a este producto (más los criterios globales)."),
    limit: z.number().int().min(1).max(10).optional(),
  }),
  async run({ query, kinds, productId, limit }, env) {
    const hits = await env.memory.recall(query, { ...(kinds ? { kinds } : {}), ...(productId ? { productId } : {}), ...(limit ? { limit } : {}) });
    for (const h of hits) if (!env.memoriesUsed.some((m) => m.id === h.id)) env.memoriesUsed.push(h);
    return { hits: hits.map((h) => ({ id: h.id, kind: h.kind, content: h.content, productId: h.productId, createdAt: h.createdAt, score: h.score })) };
  },
});

export const remember = tool({
  name: "remember",
  description: "Guarda en la memoria ejecutiva un criterio, preferencia o hecho duradero que el CEO pide recordar (p. ej. un margen objetivo, un proveedor vetado). Las decisiones de aprobación/rechazo NO se guardan aquí: las registra el CEO en el Command Center.",
  input: z.object({
    kind: z.enum(["RISK_CRITERIA", "PRODUCT_NOTE", "SUPPLIER_NOTE", "MARKET_INSIGHT"]),
    content: z.string().min(5).max(1000),
    productId: z.string().optional(),
  }),
  async run({ kind, content, productId }, env) {
    const r = await env.memory.remember({ kind, content, productId: productId ?? null, metadata: { source: "jarvis", runId: env.runId }, createdAt: env.asOf });
    return { id: r.id, created: r.created, kind, content };
  },
});

export const dailyBriefing = tool({
  name: "daily_briefing",
  description: "Briefing ejecutivo del día: oportunidades activas, alertas del pipeline (knockouts, erosión de margen, margen al límite, datos incompletos, agentes fallidos), alertas de mercado activas de los marketplaces (Amazon Retail, precio por debajo, subida de tarifas…) y siguientes pasos por responsable.",
  input: z.object({}),
  async run(_i, env) {
    const since = new Date(env.asOf.getTime() - env.policy.briefing.failedRunsWindowHours * 3_600_000);
    const [products, runs, market, learning] = await Promise.all([
      env.data.pipeline(), env.data.recentRuns(since), env.data.marketAlerts ? env.data.marketAlerts() : Promise.resolve([]),
      env.data.learningNotice ? env.data.learningNotice() : Promise.resolve(null),
    ]);
    const rank = { CRITICAL: 0, WARNING: 1, INFO: 2 } as const;
    const marketAlerts = [...market].sort((a, b) => rank[a.severity] - rank[b.severity] || b.lastSeenAt.localeCompare(a.lastSeenAt)).slice(0, 10);
    return { ...buildBriefing(products, runs, env.asOf, env.gatekeeper, env.policy, learning), marketAlerts };
  },
});

export const delegate = tool({
  name: "delegate",
  description: "Delega subtareas EN PARALELO en los agentes departamentales (HUNTER, SOURCING, COMPLIANCE, LISTING, MEDIA_BUYER, CFO) sobre una evaluación. Cada agente trabaja con sus herramientas deterministas y devuelve un informe estructurado con evidencias. Los informes de SOURCING, CFO y COMPLIANCE los consolida el Head of Product & Supply Chain (Supply Brief) y los de LISTING y MEDIA_BUYER el Head of Growth & Launch (Growth Brief): recibes sus briefs (veredicto, vetos, contradicciones, condiciones y cifras clave) en `briefs`; HUNTER te informa directamente. Un agente por tarea; objetivos concretos.",
  input: z.object({
    tasks: z.array(z.object({
      agent: departmentAgentSchema,
      objective: z.string().min(5).max(2000),
      evaluationId: z.string().min(1),
    })).min(1).max(6),
  }),
  async run({ tasks }, env) {
    const seen = new Set<string>();
    for (const t of tasks) {
      const k = `${t.agent}:${t.evaluationId}`;
      if (seen.has(k)) throw new JarvisToolError(`Tarea duplicada para ${t.agent} sobre ${t.evaluationId}: une los objetivos en una sola tarea.`);
      seen.add(k);
    }
    const reports = await env.delegate(tasks);
    env.delegated.push(...reports);
    const briefs = await productBriefs(reports, env.data, env.asOf, env.gatekeeper);
    env.briefs.push(...briefs);
    return {
      reports: reports.map((r) => {
        const base = { agent: r.agent, runId: r.runId, evaluationId: r.evaluationId, status: r.status, error: r.error, recommendation: r.recommendation, confidence: r.confidence, summary: r.summary, consultations: r.consultations };
        // Level 2: an analyst's detail reaches Jarvis only through its Manager's brief (artifacts stay listed for the CEO)
        const via = managerOf(r.agent);
        if (via) return { ...base, via, findings: [], metrics: {}, actions: [], artifacts: r.report?.artifacts.map((a) => ({ kind: a.kind, title: a.title })) ?? [] };
        return {
          ...base, via: null,
          findings: r.report?.findings.map((f) => ({ title: f.title, severity: f.severity, detail: f.detail })) ?? [],
          metrics: r.report?.metrics ?? {},
          actions: r.report?.actions ?? [],
          artifacts: r.report?.artifacts.map((a) => ({ kind: a.kind, title: a.title })) ?? [],
        };
      }),
      briefs: briefs.map((b) => ({
        managerKey: b.managerKey, evaluationId: b.evaluationId, productName: b.productName, recommendation: b.recommendation, headline: b.headline,
        notConsulted: b.notConsulted, keyFigures: b.keyFigures,
        conflicts: b.conflicts.map((c) => ({ type: c.type, title: c.title, effect: c.effect, positions: c.positions, resolution: c.resolution })),
        conditions: b.conditions,
      })),
    };
  },
});

export const launchMission = tool({
  name: "launch_mission",
  description: "Despliega una misión del enjambre de inteligencia de mercado: los Scouts (TikTok Shop, Meta Ads Library, Alibaba/1688, arbitraje entre marketplaces y Hunter con Helium 10) investigan en paralelo, el Head of Market Intelligence consolida y te entrega su Executive Brief con tus propuestas. Úsala para órdenes de investigación de nichos o de búsqueda de productos («investiga el nicho de…»). Devuelve el id de la misión; el CEO la sigue en directo en la Sala de Juntas.",
  input: z.object({
    query: z.string().min(4).max(500).describe("La orden del CEO tal cual (de ella salen nicho, palabras clave y mercados)."),
    keywords: z.array(z.string().min(2).max(60)).max(6).optional().describe("Palabras clave en inglés, si el CEO las da."),
    markets: z.array(z.enum(["US", "UK", "DE", "FR", "IT", "ES"])).max(6).optional(),
  }),
  async run({ query, keywords, markets }, env) {
    if (!env.missions) throw new JarvisToolError("El enjambre no está disponible en este entorno (sin base de datos de misiones).");
    const m = await env.missions.launch(query, { ...(keywords?.length ? { keywords } : {}), ...(markets?.length ? { markets } : {}) });
    const launched = { missionId: m.missionId, query, mode: m.mode, niche: m.niche, keywords: m.keywords, markets: m.markets };
    env.launched.push(launched);
    return { ...launched, projectId: m.projectId, followAt: `/sala-de-juntas?mission=${m.missionId}`, note: "Misión en marcha; las propuestas llegarán al Kanban del Command Center." };
  },
});

export const swarmStatus = tool({
  name: "swarm_status",
  description: "Estado de las últimas misiones del enjambre: titular del Executive Brief del Head of Market Intelligence, oportunidades, conflictos y tus propuestas por oportunidad (VALIDAR / PEDIR MÁS DATOS / DESCARTAR). Solo ves los briefs de los Managers, no los informes de los Scouts.",
  input: z.object({ limit: z.number().int().min(1).max(5).optional() }),
  async run({ limit }, env) {
    if (!env.missions) throw new JarvisToolError("El enjambre no está disponible en este entorno (sin base de datos de misiones).");
    return { missions: await env.missions.recent(limit ?? 3) };
  },
});

export const stressPortfolio = tool({
  name: "stress_portfolio",
  description: "Análisis masivo del pipeline por rondas: pasa la última evaluación de cada producto (no archivado) por el 12-Point Gatekeeper, 7 escenarios adversos (guerra de precios, fábrica +15 %, flete ×2, arancel US, dólar fuerte, devoluciones, combinado) y sus puntos de ruptura (cuánto puede bajar el precio o subir la fábrica antes de un knockout). Devuelve el embudo de 4 rondas, el ranking y qué escenario rompe más productos. Solo informa: no crea evaluaciones ni mueve etapas.",
  input: z.object({ limit: z.number().int().min(1).max(20).optional() }),
  async run({ limit }, env) {
    const products = (await env.data.pipeline()).filter((p) => p.latest && p.stage !== "ARCHIVED");
    const inputs: CandidateInput[] = [];
    const productOf = new Map<string, { productId: string; name: string; stage: PipelineStage }>();
    for (const p of products) {
      const ctx = await env.data.agentContext(p.latest!.evaluationId, env.asOf);
      if (!ctx?.candidate) continue;
      inputs.push(ctx.candidate);
      productOf.set(ctx.candidate.id, { productId: p.productId, name: p.name, stage: p.stage });
    }
    if (!inputs.length) throw new JarvisToolError("No hay productos evaluados en el pipeline para el análisis masivo.");
    const r = evaluatePortfolio(inputs, { evaluatedAt: env.asOf, policy: env.gatekeeper });
    return {
      policyVersion: r.policyVersion, products: r.stats.valid, finalists: r.stats.finalists,
      funnel: r.funnel.map((f) => ({ round: f.round, label: f.label, entered: f.entered, passed: f.passed })),
      scenarioBreaks: r.stats.scenarioBreaks.filter((x) => x.count > 0),
      ranking: r.entries.slice(0, limit ?? 10).map((e) => ({
        rank: e.rank, productId: productOf.get(e.candidateId)?.productId ?? null, name: productOf.get(e.candidateId)?.name ?? e.name,
        stage: productOf.get(e.candidateId)?.stage ?? null, finalist: e.finalist, eliminatedIn: e.eliminatedIn,
        reason: e.rounds.find((x) => !x.passed)?.reason ?? null, verdict: e.base.verdict, score: e.base.totalScore, portfolioScore: e.portfolioScore,
        robustness: e.robustness, netMargin: e.base.netMargin, currency: e.currency, maxPriceDrop: e.breakingPoints.maxPriceDrop,
        maxCostIncrease: e.breakingPoints.maxCostIncrease, minViablePrice: e.breakingPoints.minViablePrice, priceRiseNeeded: e.breakingPoints.priceRiseNeeded,
        brokenBy: e.scenarios.filter((x) => !x.passesEconomics).map((x) => x.label),
      })),
      thresholds: PORTFOLIO_POLICY.rounds,
    };
  },
});

type ProjectSnapshotAction = NonNullable<ProjectSnapshot["chosen"]>["actions"][number];

export const projectPlan = tool({
  name: "project_plan",
  description: "Plan del Director de Proyecto para la primera inversión (producto desde China, venta en Amazon EE. UU.): producto elegido, lote, inversión total (producto + PPC + lanzamiento), beneficio por escenario antes y después de impuestos, condiciones, la mesa de lanzamiento (importación y aduanas, logística, calidad, marca, impuestos, sectores) y las próximas acciones con fecha, marcando las que hace el CEO (pagar, publicar, trámites). Úsala para «¿cómo va el proyecto?», «¿cuánto vamos a ganar?», «¿qué toca hacer?», aranceles, aduanas o marca. Solo lee: el Director planifica, nunca paga.",
  input: z.object({ nextActions: z.number().int().min(1).max(20).optional().describe("Cuántas acciones próximas devolver (por defecto 8).") }),
  async run({ nextActions }, env) {
    if (!env.data.projectPlan) throw new JarvisToolError("El plan del Director no está disponible en este entorno (sin base de datos).");
    const p = await env.data.projectPlan();
    if (!p) throw new JarvisToolError("El Director aún no ha hecho ningún plan: se calcula cada día después del Top 5 o desde la sala Director de Proyecto.");
    if (!p.chosen) return { ...p, ceoNext: [] as ProjectSnapshotAction[], followAt: "/director", note: "El Director no tiene producto que planificar ahora mismo: mira su titular." };
    const today = env.asOf.toISOString().slice(0, 10);
    const upcoming = p.chosen.actions.filter((a) => a.date >= today).slice(0, nextActions ?? 8);
    return { ...p, chosen: { ...p.chosen, actions: upcoming }, ceoNext: upcoming.filter((a) => a.owner === "CEO").slice(0, 4), followAt: "/director" };
  },
});

export const proposeDecisionTool = tool({
  name: "propose_decision",
  description: "Propone al CEO aprobar (APPROVE), rechazar (REJECT) o dejar en espera (HOLD) un producto, con su justificación. Es solo una propuesta: el CEO decide en el Command Center. Regla de referencia: Gatekeeper REJECT, algún agente NO_GO o algún brief de Manager NO_GO → REJECT; PASS, todos los agentes GO/INFO y todos los briefs GO (si los hay) → APPROVE; en otro caso HOLD.",
  input: z.object({
    evaluationId: z.string().min(1),
    type: z.enum(["APPROVE", "REJECT", "HOLD"]),
    rationale: z.string().min(10).max(1500),
  }),
  async run({ evaluationId, type, rationale }, env) {
    const e = await env.data.evaluation(evaluationId);
    if (!e) throw new JarvisToolError(`Evaluación ${evaluationId} no encontrada.`);
    const proposal: DecisionProposal = {
      productId: e.productId, productName: e.name, evaluationId, type, rationale,
      basis: {
        verdict: e.result.verdict, score: e.result.totalScore,
        agents: env.delegated.filter((d) => d.evaluationId === evaluationId).map((d) => ({ agent: d.agent, runId: d.runId, recommendation: d.recommendation })),
        ...briefBasis(env.briefs, evaluationId),
      },
    };
    const i = env.proposals.findIndex((p) => p.evaluationId === evaluationId);
    if (i >= 0) env.proposals[i] = proposal; else env.proposals.push(proposal);
    return { proposed: true, ...proposal, note: "Propuesta registrada para el CEO; no se ha tomado ninguna decisión." };
  },
});

function briefBasis(briefs: ProductBrief[], evaluationId: string): Pick<DecisionProposal["basis"], "supply" | "growth"> {
  const pick = (key: string) => { const b = briefs.find((x) => x.evaluationId === evaluationId && x.managerKey === key); return b ? { recommendation: b.recommendation, headline: b.headline } : undefined; };
  const supply = pick("HEAD_PRODUCT_SUPPLY");
  const growth = pick("HEAD_GROWTH");
  return { ...(supply ? { supply } : {}), ...(growth ? { growth } : {}) };
}

export const JARVIS_TOOLS: Record<string, JarvisTool> = Object.fromEntries(
  [searchMemory, pipelineOverview, findProducts, getEvaluation, delegate, proposeDecisionTool, dailyBriefing, remember, launchMission, swarmStatus, stressPortfolio, projectPlan].map((t) => [t.name, t as unknown as JarvisTool]),
);
export const JARVIS_TOOL_NAMES = Object.keys(JARVIS_TOOLS);

/** Validate with zod and run; expected failures become is_error tool results. */
export async function runJarvisTool(name: string, input: unknown, env: JarvisToolEnv): Promise<{ output?: unknown; error?: string }> {
  const t = JARVIS_TOOLS[name];
  if (!t) return { error: `Herramienta desconocida: ${name}` };
  const parsed = t.input.safeParse(input ?? {});
  if (!parsed.success) {
    return { error: `Entrada inválida para ${name}: ${parsed.error.issues.map((i) => `${i.path.join(".") || "(raíz)"}: ${i.message}`).join("; ")}` };
  }
  try {
    return { output: await t.run(parsed.data, env) };
  } catch (e) {
    if (e instanceof JarvisToolError) return { error: e.message };
    return { error: `Error interno en ${name}: ${(e as Error).message}` };
  }
}
