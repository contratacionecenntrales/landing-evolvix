import { departmentAgentSchema, type AgentReport, type DepartmentAgent } from "@evolvix/agents";
import type { GatekeeperPolicy } from "@evolvix/gatekeeper";
import { z } from "zod";
import { buildBriefing, STAGE_LABEL } from "./briefing.js";
import { summarizeEvaluation, type JarvisData, type PipelineStage } from "./data.js";
import { matchProducts } from "./intent.js";
import { MEMORY_KINDS, type JarvisMemory, type MemoryHit } from "./memory.js";
import type { JarvisPolicy } from "./policy.js";
import type { DecisionProposal, DelegatedOutcome } from "./proposals.js";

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
  /** Turn-scoped collectors (persisted in the Jarvis run output). */
  proposals: DecisionProposal[];
  delegated: DelegatedReport[];
  memoriesUsed: MemoryHit[];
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
    const [products, runs, market] = await Promise.all([
      env.data.pipeline(), env.data.recentRuns(since), env.data.marketAlerts ? env.data.marketAlerts() : Promise.resolve([]),
    ]);
    const rank = { CRITICAL: 0, WARNING: 1, INFO: 2 } as const;
    const marketAlerts = [...market].sort((a, b) => rank[a.severity] - rank[b.severity] || b.lastSeenAt.localeCompare(a.lastSeenAt)).slice(0, 10);
    return { ...buildBriefing(products, runs, env.asOf, env.gatekeeper, env.policy), marketAlerts };
  },
});

export const delegate = tool({
  name: "delegate",
  description: "Delega subtareas EN PARALELO en los agentes departamentales (HUNTER, SOURCING, COMPLIANCE, LISTING, MEDIA_BUYER, CFO) sobre una evaluación. Cada agente trabaja con sus herramientas deterministas y devuelve un informe estructurado con evidencias. Un agente por tarea; objetivos concretos.",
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
    return {
      reports: reports.map((r) => ({
        agent: r.agent, runId: r.runId, evaluationId: r.evaluationId, status: r.status, error: r.error,
        recommendation: r.recommendation, confidence: r.confidence, summary: r.summary,
        findings: r.report?.findings.map((f) => ({ title: f.title, severity: f.severity, detail: f.detail })) ?? [],
        metrics: r.report?.metrics ?? {},
        actions: r.report?.actions ?? [],
        artifacts: r.report?.artifacts.map((a) => ({ kind: a.kind, title: a.title })) ?? [],
        consultations: r.consultations,
      })),
    };
  },
});

export const proposeDecisionTool = tool({
  name: "propose_decision",
  description: "Propone al CEO aprobar (APPROVE), rechazar (REJECT) o dejar en espera (HOLD) un producto, con su justificación. Es solo una propuesta: el CEO decide en el Command Center. Regla de referencia: Gatekeeper REJECT o algún agente NO_GO → REJECT; PASS y todos los agentes GO/INFO → APPROVE; en otro caso HOLD.",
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
      },
    };
    const i = env.proposals.findIndex((p) => p.evaluationId === evaluationId);
    if (i >= 0) env.proposals[i] = proposal; else env.proposals.push(proposal);
    return { proposed: true, ...proposal, note: "Propuesta registrada para el CEO; no se ha tomado ninguna decisión." };
  },
});

export const JARVIS_TOOLS: Record<string, JarvisTool> = Object.fromEntries(
  [searchMemory, pipelineOverview, findProducts, getEvaluation, delegate, proposeDecisionTool, dailyBriefing, remember].map((t) => [t.name, t as unknown as JarvisTool]),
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
