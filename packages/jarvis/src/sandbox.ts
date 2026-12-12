import { normalizeText, SANDBOX_MODEL, type ContentBlock, type LlmResponse, type TextSink } from "@evolvix/agents";
import { AGENT_NAME, STAGE_LABEL } from "./briefing.js";
import type { DecisionType } from "./data.js";
import { money, pct, num } from "./format.js";

const eurN = (x: number) => `${String(Math.round(x)).replace(/\B(?=(\d{3})+(?!\d))/g, ".")} €`;
import { matchStem } from "./intent.js";
import type { JarvisLlm, JarvisLlmRequest } from "./llm.js";
import { MEMORY_KIND_LABEL, type MemoryKind } from "./memory.js";
import { JARVIS_POLICY, type JarvisPolicy } from "./policy.js";
import { proposeDecision, type DelegatedOutcome } from "./proposals.js";
import type { GrowthBrief, SupplyBrief } from "@evolvix/intelligence";
import type { dailyBriefing, delegate, findProducts, getEvaluation, launchMission, pipelineOverview, remember, searchMemory, proposeDecisionTool, swarmStatus, stressPortfolio, projectPlan } from "./tools.js";

type Out<T extends { run: (...a: never[]) => Promise<unknown> }> = Awaited<ReturnType<T["run"]>>;
interface Outputs {
  search_memory: Out<typeof searchMemory>;
  remember: Out<typeof remember>;
  daily_briefing: Out<typeof dailyBriefing>;
  pipeline_overview: Out<typeof pipelineOverview>;
  find_products: Out<typeof findProducts>;
  get_evaluation: Out<typeof getEvaluation>;
  delegate: Out<typeof delegate>;
  propose_decision: Out<typeof proposeDecisionTool>;
  launch_mission: Out<typeof launchMission>;
  swarm_status: Out<typeof swarmStatus>;
  stress_portfolio: Out<typeof stressPortfolio>;
  project_plan: Out<typeof projectPlan>;
}
interface State {
  req: JarvisLlmRequest;
  calls: Array<{ id: string; name: string; ok: boolean; error?: string }>;
  out: { [K in keyof Outputs]?: Outputs[K] };
  /** Every memory hit of the turn (search_memory may run twice). */
  memory: Outputs["search_memory"]["hits"];
}
interface Call { name: keyof Outputs; input: unknown; note: string }
type Step = (s: State) => Call | null;

export const REC_LABEL: Record<string, string> = { GO: "Adelante", NO_GO: "No seguir", REVIEW: "Revisar", INFO: "Informativo" };
export const DECISION_LABEL: Record<DecisionType, string> = { APPROVE: "Aprobar", REJECT: "Rechazar", HOLD: "En espera" };
const SUPPLY_LABEL = { GO: "Adelante", NO_GO: "No seguir", REVIEW: "Revisar con condiciones" } as const;
const GROWTH_LABEL: Record<GrowthBrief["recommendation"], string> = { GO: "Listo para lanzar", NO_GO: "No lanzar", REVIEW: "Lanzar con condiciones" };
const MISSION_STATUS: Record<string, string> = { QUEUED: "en cola", RUNNING: "en curso", SUCCEEDED: "completada", PARTIAL: "completada con fuentes ausentes", FAILED: "fallida" };

const TRIGGER = /^\s*(jarvis[,:]?\s*)?(por favor[,]?\s*)?(recuerda|apunta|anota|memoriza|ten en cuenta)(\s+que)?[\s:,]*/i;

/** What to store for "recuerda que …": the statement without the trigger words, and its kind. */
export function memoryFromMessage(message: string, hasFocus: boolean): { kind: Exclude<MemoryKind, "DECISION" | "CONVERSATION">; content: string } | null {
  const content = message.replace(TRIGGER, "").trim();
  if (content.length < 5) return null;
  const n = normalizeText(content);
  const any = (stems: string[]) => stems.some((s) => matchStem(n, s));
  const kind = any(["margen", "roi", "riesgo", "criterio", "umbral", "objetivo", "minimo", "maximo", "acos", "lead time", "nunca", "siempre"])
    ? "RISK_CRITERIA"
    : any(["proveedor", "fabrica", "fabricante", "supplier"]) ? "SUPPLIER_NOTE"
    : hasFocus ? "PRODUCT_NOTE" : "MARKET_INSIGHT";
  return { kind, content: content[0]!.toUpperCase() + content.slice(1) };
}

const targetEvaluation = (s: State): string | null => {
  const focus = s.req.situation.focus;
  if (focus) return focus.evaluationId;
  const m = s.out.find_products?.matches ?? [];
  if (m.length === 0 || !m[0]!.evaluationId) return null;
  if (m.length > 1 && m[1]!.match === m[0]!.match) return null; // ambiguous
  return m[0]!.evaluationId;
};

const wantsWork = (s: State) => s.req.situation.routing.agents.length > 0;
const wantsRecall = (s: State) => s.req.situation.routing.intents.includes("RECALL");

/** Product the turn is about: the focus, or an unambiguous name match. */
const targetProduct = (s: State): { productId: string; name: string } | null => {
  const f = s.req.situation.focus;
  if (f) return { productId: f.productId, name: f.name };
  const m = s.out.find_products?.matches ?? [];
  if (m.length === 0 || (m.length > 1 && m[1]!.match === m[0]!.match)) return null;
  return { productId: m[0]!.productId, name: m[0]!.name };
};

/** Deterministic plan: memory → explicit intents → resolve product → delegate in parallel → propose. */
const STEPS: Step[] = [
  (s) => ({ name: "search_memory", input: { query: s.req.situation.message, limit: 5, ...(s.req.situation.focus ? { productId: s.req.situation.focus.productId } : {}) }, note: "Consulto la memoria ejecutiva." }),
  (s) => {
    if (!s.req.situation.routing.intents.includes("REMEMBER")) return null;
    const m = memoryFromMessage(s.req.situation.message, Boolean(s.req.situation.focus));
    if (!m) return null;
    return { name: "remember", input: { ...m, ...(m.kind === "PRODUCT_NOTE" && s.req.situation.focus ? { productId: s.req.situation.focus.productId } : {}) }, note: "Lo guardo en la memoria." };
  },
  (s) => (s.req.situation.routing.intents.includes("MISSION")
    ? { name: "launch_mission", input: { query: s.req.situation.message }, note: "Despliego el enjambre de inteligencia de mercado." } : null),
  (s) => (s.req.situation.routing.intents.includes("SWARM") && !s.req.situation.routing.intents.includes("MISSION")
    ? { name: "swarm_status", input: { limit: 3 }, note: "Reviso los Executive Briefs del enjambre." } : null),
  (s) => (s.req.situation.routing.intents.includes("BRIEFING") ? { name: "daily_briefing", input: {}, note: "Preparo el briefing del día." } : null),
  (s) => (s.req.situation.routing.intents.includes("PIPELINE") && !s.req.situation.routing.intents.includes("PORTFOLIO") ? { name: "pipeline_overview", input: {}, note: "Reviso el pipeline." } : null),
  (s) => (s.req.situation.routing.intents.includes("PORTFOLIO") ? { name: "stress_portfolio", input: { limit: 10 }, note: "Paso todo el pipeline por las 4 rondas y los escenarios de estrés." } : null),
  (s) => (s.req.situation.routing.intents.includes("PROJECT") ? { name: "project_plan", input: { nextActions: 8 }, note: "Leo el plan del Director de Proyecto y su mesa de lanzamiento." } : null),
  (s) => ((wantsWork(s) || wantsRecall(s)) && !s.req.situation.focus ? { name: "find_products", input: { query: s.req.situation.message }, note: "Identifico el producto." } : null),
  (s) => {
    const id = wantsWork(s) ? targetEvaluation(s) : null;
    return id ? { name: "get_evaluation", input: { evaluationId: id }, note: "Leo la última evaluación del Gatekeeper." } : null;
  },
  (s) => {
    const p = wantsWork(s) || wantsRecall(s) ? targetProduct(s) : null;
    return p
      ? { name: "search_memory", input: { query: `${p.name} decisión nota proveedor`, productId: p.productId, kinds: ["DECISION", "PRODUCT_NOTE", "SUPPLIER_NOTE", "CONVERSATION"], limit: 5 }, note: "Repaso lo que ya sabemos de este producto." }
      : null;
  },
  (s) => {
    const e = s.out.get_evaluation;
    if (!e || !wantsWork(s)) return null;
    const { agents } = s.req.situation.routing;
    const tasks = agents.map((agent) => ({
      agent, evaluationId: e.summary.evaluationId,
      objective: `${JARVIS_POLICY.routing.objectives[agent]}\n\nPetición del CEO: «${s.req.situation.message}»`,
    }));
    return { name: "delegate", input: { tasks }, note: `Delego en paralelo: ${agents.map((a) => AGENT_NAME[a]).join(", ")}.` };
  },
  (s) => {
    const e = s.out.get_evaluation;
    const d = s.out.delegate;
    if (!e || !d) return null;
    const { agents, intents } = s.req.situation.routing;
    if (!["DISCOVERED", "SCREENING", "REVIEW"].includes(e.stage)) return null;
    if (!intents.includes("DECISION") && !agents.includes("HUNTER")) return null;
    const outcomes: DelegatedOutcome[] = d.reports.map((r) => ({ agent: r.agent, runId: r.runId, status: r.status, recommendation: r.recommendation, summary: r.summary }));
    const p = proposeDecision(e.summary, outcomes, d.briefs.filter((b) => b.evaluationId === e.summary.evaluationId));
    return { name: "propose_decision", input: { evaluationId: e.summary.evaluationId, type: p.type, rationale: p.rationale }, note: "Preparo mi propuesta de decisión." };
  },
  (s) => {
    const { agents, intents } = s.req.situation.routing;
    const idle = agents.length === 0 && !intents.some((i) => ["REMEMBER", "BRIEFING", "PIPELINE", "RECALL", "MISSION", "SWARM", "PORTFOLIO", "PROJECT"].includes(i));
    return idle ? { name: "pipeline_overview", input: {}, note: "Reviso el pipeline." } : null;
  },
];

/**
 * Deterministic Jarvis for EVOLVIX_MODE=SANDBOX. Stateless like the agent sandbox: each call
 * replays the tool results of the turn, runs the fixed plan above over the real Jarvis tools and
 * finally composes the answer only from tool outputs, streamed in fixed-size chunks.
 */
export class SandboxJarvisLlm implements JarvisLlm {
  readonly mode = "SANDBOX" as const;
  readonly model = SANDBOX_MODEL;
  constructor(private readonly policy: JarvisPolicy = JARVIS_POLICY) {}

  async respond(req: JarvisLlmRequest, onText: TextSink): Promise<LlmResponse> {
    const s = replay(req);
    const turn = s.calls.length + 1;
    const reply = (content: ContentBlock[], stop: LlmResponse["stopReason"]): LlmResponse => ({
      id: `msg_sbx_jarvis_${turn}`, model: SANDBOX_MODEL, content, stopReason: stop, stopDetails: null,
      usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0 },
    });
    let pos = 0;
    for (const step of STEPS) {
      const call = step(s);
      if (!call) continue;
      if (pos < s.calls.length) { pos++; continue; }
      onText(call.note);
      return reply([{ type: "text", text: call.note, citations: null }, { type: "tool_use", id: `toolu_sbx_jarvis_${turn}`, name: call.name, input: call.input }], "tool_use");
    }
    const answer = compose(s, this.policy);
    for (const chunk of chunks(answer, this.policy.llm.sandboxChunkChars)) onText(chunk);
    return reply([{ type: "text", text: answer, citations: null }], "end_turn");
  }
}

/** Split at whitespace into ~size-character pieces that concatenate back to the text. */
export function chunks(text: string, size: number): string[] {
  const out: string[] = [];
  let cur = "";
  for (const part of text.split(/(?<=\s)/)) {
    if (cur.length + part.length > size && cur) { out.push(cur); cur = ""; }
    cur += part;
  }
  if (cur) out.push(cur);
  return out;
}

function replay(req: JarvisLlmRequest): State {
  const s: State = { req, calls: [], out: {}, memory: [] };
  const names = new Map<string, string>();
  for (const m of req.messages) {
    if (typeof m.content === "string") continue;
    for (const b of m.content ?? []) {
      if (b.type === "tool_use") names.set(b.id, b.name);
      if (b.type !== "tool_result") continue;
      const name = names.get(b.tool_use_id) ?? "?";
      const text = typeof b.content === "string" ? b.content : (b.content ?? []).map((x) => ("text" in x ? x.text : "")).join("");
      const ok = b.is_error !== true;
      s.calls.push({ id: b.tool_use_id, name, ok, ...(ok ? {} : { error: text }) });
      if (!ok) continue;
      const value = JSON.parse(text);
      (s.out as Record<string, unknown>)[name] = value;
      if (name === "search_memory") for (const h of (value as Outputs["search_memory"]).hits) if (!s.memory.some((m) => m.id === h.id)) s.memory.push(h);
    }
  }
  return s;
}

function compose(s: State, policy: JarvisPolicy): string {
  const { situation } = s.req;
  const parts: string[] = [];
  const o = s.out;

  if (o.remember) {
    parts.push(`Anotado en memoria como **${MEMORY_KIND_LABEL[o.remember.kind]}**${o.remember.created ? "" : " (actualizado)"}: «${o.remember.content}».`);
    if (o.remember.kind === "RISK_CRITERIA") {
      parts.push(`Lo aplicaré en mis recomendaciones. Los umbrales automáticos del Gatekeeper no cambian con una nota: siguen en la política ${s.req.situation.gatekeeperVersion}; para cambiarlos hay que versionar una política nueva.`);
    }
  } else if (situation.routing.intents.includes("REMEMBER")) {
    parts.push("No he encontrado qué recordar: dime la frase completa, p. ej. «Recuerda que el margen mínimo para suplementos es 35 %».");
  }

  // a portfolio question («¿qué aguanta una guerra de precios?») is about every product: no product to identify
  const portfolioOnly = Boolean(o.stress_portfolio) && (o.find_products?.matches ?? []).length === 0 && !situation.focus;
  if (situation.routing.agents.length > 0 && !o.get_evaluation && !portfolioOnly) {
    const m = o.find_products?.matches ?? [];
    const failed = s.calls.find((c) => c.name === "get_evaluation" && !c.ok);
    parts.push(failed ? `No pude leer la evaluación: ${failed.error}`
      : m.length > 1 ? `Hay varios productos posibles: ${m.slice(0, 4).map((x) => `**${x.name}**`).join(", ")}. Elige uno en «Producto en foco» o dime cuál.`
      : m.length === 1 && !m[0]!.evaluationId ? `**${m[0]!.name}** aún no tiene evaluación del Gatekeeper: complétala en su nicho antes de delegar.`
      : "No identifico el producto. Selecciónalo en «Producto en foco» o dime su nombre.");
  }

  const e = o.get_evaluation;
  if (e) {
    const sm = e.summary;
    parts.push(`**${e.name}** — Gatekeeper **${num(sm.totalScore, 1)}/100 → ${sm.verdict}** · ${STAGE_LABEL[e.stage]}.`);
    const ue = e.unitEconomics.find((u) => u.marketplace === sm.primary?.marketplace) ?? e.unitEconomics[0];
    if (ue) {
      parts.push(`Escandallo ${ue.marketplace}: precio ${money(ue.sellingPrice, ue.currency)}, landed ${money(ue.landedCost, ue.currency)}, costes totales ${money(ue.totalCosts, ue.currency)} → beneficio ${money(ue.netProfit, ue.currency)}/ud, margen ${pct(ue.netMargin)}, ROI ${pct(ue.roi, 0)}${ue.complete ? "" : " (incompleto: faltan tarifas)"}.`);
    }
    if (situation.routing.regions.length) {
      const wanted = new Set<string>(situation.routing.regions);
      if (wanted.has("EU")) wanted.add("UK"); // «Europa» in Evolvix scope = Amazon EU incl. UK
      const rows = e.unitEconomics.filter((u) => wanted.has(regionOf(u.marketplace)));
      if (rows.length) {
        parts.push(["**Por mercado**", ...rows.map((u) => `- ${u.marketplace}: ${money(u.sellingPrice, u.currency)} → beneficio ${money(u.netProfit, u.currency)}/ud, margen ${pct(u.netMargin)}, ROI ${pct(u.roi, 0)}${u.complete ? "" : " (incompleto)"}`)].join("\n"));
      }
    }
    const covered = new Set(sm.markets.map(regionOf));
    const missing = situation.routing.regions.filter((r) => !covered.has(r) && !(r === "EU" && covered.has("UK")));
    if (missing.length) {
      parts.push(`Ojo: la evaluación solo tiene datos de ${sm.markets.join(", ")}. Para ${missing.join(" y ")} faltan precio, IVA y tarifas de fulfilment: añade esos mercados al candidato y reevalúa; no extrapolo márgenes.`);
    }
  }

  const d = o.delegate;
  if (d) {
    parts.push(["**Agentes**", ...d.reports.map((r) => r.status === "SUCCEEDED"
      ? `- **${AGENT_NAME[r.agent]}** · ${REC_LABEL[r.recommendation ?? "INFO"]} (${num((r.confidence ?? 0) * 100, 0)} %): ${r.summary}${r.consultations.length ? ` Consultó a ${r.consultations.map((c) => AGENT_NAME[c.agent]).join(", ")}.` : ""}`
      : `- **${AGENT_NAME[r.agent]}** · no completó su análisis: ${r.error}`)].join("\n"));
  }
  for (const b of d?.briefs ?? []) {
    const conflicts = b.conflicts.filter((c) => c.effect !== "NOTED");
    let figures: string;
    let title: string;
    if (b.managerKey === "HEAD_GROWTH") {
      const kf = b.keyFigures as GrowthBrief["keyFigures"];
      title = `**Head of Growth & Launch** — ${GROWTH_LABEL[b.recommendation]}`;
      figures = [
        kf.breakEvenAcos !== null && kf.expectedAcos !== null ? `ACOS esperado ${pct(kf.expectedAcos)} frente a equilibrio ${pct(kf.breakEvenAcos)}` : null,
        kf.keywordCoverage !== null ? `cobertura de keywords ${pct(kf.keywordCoverage)}` : null,
        kf.launchBudget !== null && kf.currency ? `presupuesto de lanzamiento ${money(kf.launchBudget, kf.currency)}` : null,
        kf.maxAffiliateCommission !== null ? `afiliados hasta ${pct(kf.maxAffiliateCommission)}` : null,
      ].filter(Boolean).join(" · ");
    } else {
      const kf = b.keyFigures as SupplyBrief["keyFigures"];
      title = `**Head of Product & Supply Chain** — ${SUPPLY_LABEL[b.recommendation]}`;
      figures = [
        kf.netMargin !== null ? `margen conservador ${pct(kf.netMargin)}` : null,
        kf.landedCost !== null && kf.currency ? `landed ${money(kf.landedCost, kf.currency)}` : null,
        kf.peakCashNeed !== null && kf.currency ? `caja máxima ${money(kf.peakCashNeed, kf.currency)}` : null,
        kf.leadTimeDays !== null ? `plazo ${kf.leadTimeDays} d` : null,
        kf.blockingRequirements !== null ? `${kf.blockingRequirements} requisito(s) bloqueante(s)` : null,
      ].filter(Boolean).join(" · ");
    }
    parts.push([
      `${title}. ${b.headline}.`,
      ...(figures ? [`- Cifras: ${figures}`] : []),
      ...conflicts.map((c) => `- ⚖ ${c.title}: ${c.resolution}`),
    ].join("\n"));
  }
  const lm = o.launch_mission;
  if (lm) {
    parts.push(`**Misión desplegada** (${lm.mode === "queued" ? "en la cola del worker" : "en marcha"}): nicho «${lm.niche}» · palabras clave ${lm.keywords.map((k) => `«${k}»`).join(", ")} · mercados ${lm.markets.join(", ")}.`);
    parts.push("Cinco agentes trabajan en paralelo (TikTok Shop & Viral Spy, Meta Ads Library Spy, Alibaba & 1688 Factory Radar, Cross-Marketplace Arbitrage y Hunter); el Head of Market Intelligence cruzará sus informes y yo solo veré su Executive Brief.");
    parts.push(`Síguela en directo en la [Sala de Juntas](${lm.followAt}). Cuando termine, mis propuestas (validar, pedir más datos o descartar) aparecerán en el Kanban del Command Center para que decidas.`);
  } else if (s.req.situation.routing.intents.includes("MISSION")) {
    const failed = s.calls.find((c) => c.name === "launch_mission" && !c.ok);
    if (failed) parts.push(`No pude desplegar el enjambre: ${failed.error}`);
  }
  const ss = o.swarm_status;
  if (ss) {
    if (!ss.missions.length) parts.push("El enjambre aún no ha hecho ninguna misión. Pídeme, por ejemplo, «Investiga el nicho de accesorios para mascotas en USA y Europa».");
    for (const m of ss.missions) {
      const by = (a: string) => m.proposals.filter((x) => x.action === a);
      parts.push([
        `**Misión «${m.query}»** — ${MISSION_STATUS[m.status] ?? m.status}${m.briefHeadline ? `. ${m.briefHeadline}` : ""}.`,
        ...(by("VALIDATE").length ? [`- Validar: ${by("VALIDATE").map((x) => `${x.name} (${num(x.score * 100, 0)})`).join(", ")}`] : []),
        ...(by("MORE_DATA").length ? [`- Más datos: ${by("MORE_DATA").map((x) => x.name).join(", ")}`] : []),
        ...(by("DISCARD").length ? [`- Descartar: ${by("DISCARD").map((x) => x.name).join(", ")}`] : []),
      ].join("\n"));
    }
  } else if (s.req.situation.routing.intents.includes("SWARM") && !lm) {
    const failed = s.calls.find((c) => c.name === "swarm_status" && !c.ok);
    if (failed) parts.push(`No pude leer el estado del enjambre: ${failed.error}`);
  }

  const sp = o.stress_portfolio;
  if (sp) {
    const fin = sp.ranking.filter((x) => x.finalist);
    parts.push([
      `**Análisis masivo del pipeline** — ${sp.products} producto(s) por 4 rondas y 7 escenarios de estrés: **${sp.finalists} finalista(s)**.`,
      ...sp.funnel.map((f) => `- ${f.label}: ${f.entered} → ${f.passed}`),
    ].join("\n"));
    parts.push(["**Ranking**", ...sp.ranking.slice(0, 6).map((x) => {
      const cushion = x.finalist || x.maxPriceDrop > 0
        ? `aguanta −${pct(x.maxPriceDrop)} de precio y +${pct(x.maxCostIncrease)} de fábrica`
        : x.minViablePrice !== null ? `necesita precio ≥ ${num(x.minViablePrice, 2)} ${x.currency}` : "sin precio viable en el rango";
      return `${x.rank}. ${x.finalist ? "★ " : ""}**${x.name}** · ${num(x.score, 1)}/100 ${x.verdict} · robustez ${pct(x.robustness, 0)} · ${cushion}${x.finalist ? "" : ` — fuera en ${x.reason ?? "—"}`}`;
    })].join("\n"));
    if (sp.scenarioBreaks.length) parts.push(`**Lo que más rompe**: ${sp.scenarioBreaks.slice(0, 3).map((x) => `${x.label} (${x.count})`).join(" · ")}.`);
    parts.push(fin.length
      ? `Mi lectura: ${fin[0]!.name} es el más sólido. Es un análisis de resistencia, no una decisión: la decides tú en el Command Center; el detalle está en Análisis masivo.`
      : "Ningún producto supera las 4 rondas: conviene revisar precio o coste antes de invertir.");
  } else if (s.req.situation.routing.intents.includes("PORTFOLIO")) {
    const failed = s.calls.find((c) => c.name === "stress_portfolio" && !c.ok);
    if (failed) parts.push(`No pude hacer el análisis masivo: ${failed.error}`);
  }

  const pp = o.project_plan;
  if (pp) {
    const c = pp.chosen;
    parts.push(`**Primera inversión** (plan del Director, ${pp.planDate}) — ${pp.headline}`);
    if (c) {
      const inv = c.investment;
      parts.push(`**${c.name}** en ${c.marketplace}: ${c.units} uds (pedido mínimo ${c.moq}) · producto ${eurN(inv.productEur)} + PPC ${eurN(inv.ppcEur)} + lanzamiento ${eurN(inv.launchExtrasEur)} = **${eurN(inv.totalEur)}**.`);
      parts.push(["**Beneficio por escenario** (tras PPC; después de impuestos de referencia)", ...c.scenarios.map((x) => `- ${x.label}: ${eurN(x.profitEur)} (ROI ${pct(x.roi, 0)})${x.afterTaxEur !== null ? ` → ${eurN(x.afterTaxEur)} después de impuestos` : ""}${x.paybackDate ? ` · caja recuperada ${x.paybackDate}` : " · sin recuperar la caja"}`)].join("\n"));
      if (c.conditions.length) parts.push(["**Condiciones**", ...c.conditions.slice(0, 4).map((x) => `- ${x}`)].join("\n"));
      if (c.desk) {
        parts.push([`**${c.desk.headline}**`, ...c.desk.blockers.map((b) => `- 🔴 ${b}`),
          ...c.desk.departments.flatMap((d) => d.agents.filter((a) => a.status !== "OK").map((a) => `- 🟠 ${d.name} · ${a.name}: ${a.summary}`))].join("\n"));
      }
      const ceo = pp.ceoNext ?? [];
      if (ceo.length) parts.push(["**Lo próximo que te toca**", ...ceo.map((a) => `- ${a.date} · ${a.step}${a.costEur ? ` (${eurN(a.costEur)})` : ""}`)].join("\n"));
      parts.push("Nadie puede garantizar las ventas: el plan marca qué vigilar y qué hacer si no se cumple. Todo el detalle está en la sala Director de Proyecto; el Director planifica, los pagos los haces tú.");
    }
  } else if (s.req.situation.routing.intents.includes("PROJECT")) {
    const failed = s.calls.find((c) => c.name === "project_plan" && !c.ok);
    if (failed) parts.push(`No pude leer el plan del Director: ${failed.error}`);
  }

  const p = o.propose_decision;
  if (p) parts.push(`**Propuesta para tu decisión: ${DECISION_LABEL[p.type]}.** ${p.rationale.replace(/[.\s]+$/, "")}. Apruébala o recházala en el Command Center.`);

  const mem = [...s.memory].sort((a, b) => b.score - a.score).filter((h) => h.score >= policy.memory.minScore).slice(0, 4);
  const showMemory = mem.length > 0 && (Boolean(d) || situation.routing.intents.includes("RECALL"));
  if (showMemory) parts.push(["**Memoria aplicada**", ...mem.map((h) => `- [${MEMORY_KIND_LABEL[h.kind]}] ${h.content}`)].join("\n"));
  else if (situation.routing.intents.includes("RECALL")) parts.push("No tengo nada en memoria que encaje con esa pregunta.");

  const b = o.daily_briefing;
  if (b) {
    parts.push(`**Briefing ${b.date}** — ${b.headline}.`);
    if (b.opportunities.length) parts.push(["**Oportunidades**", ...b.opportunities.slice(0, 3).map((x) => `- ${x.title}: ${x.detail}`)].join("\n"));
    if (b.alerts.length) parts.push(["**Alertas**", ...b.alerts.slice(0, 5).map((x) => `- ${x.severity === "CRITICAL" ? "🔴" : x.severity === "WARN" ? "🟠" : "⚪"} ${x.title}: ${x.detail}`)].join("\n"));
    if (b.marketAlerts.length) {
      parts.push(["**Alertas de mercado**", ...b.marketAlerts.slice(0, 5).map((x) => `- ${x.severity === "CRITICAL" ? "🔴" : x.severity === "WARNING" ? "🟠" : "🔵"} ${x.title}${x.status === "ACKNOWLEDGED" ? " (vista)" : ""}`)].join("\n"));
    }
  }

  const pl = o.pipeline_overview;
  if (pl) {
    const counts = Object.entries(pl.counts).map(([k, v]) => `${STAGE_LABEL[k as keyof typeof STAGE_LABEL]} ${v}`).join(" · ");
    const top = [...pl.products].filter((x) => x.score !== null).sort((a, b2) => (b2.score ?? 0) - (a.score ?? 0)).slice(0, 5);
    parts.push([`**Pipeline**: ${pl.total} producto(s) — ${counts}.`, ...top.map((x) => `- ${x.name}: ${num(x.score!, 1)}/100 ${x.verdict} · ${x.stageLabel}${x.netMargin !== null ? ` · margen ${pct(x.netMargin)}` : ""}`)].join("\n"));
  }

  const steps = [
    ...(b ? b.nextSteps.slice(0, 5).map((n) => ({ owner: n.owner, action: n.title })) : []),
    ...(d ? d.reports.flatMap((r) => r.actions.filter((a) => a.priority === "P1")).slice(0, 5) : []),
  ];
  const managerActions = (d?.briefs ?? []).flatMap((b) => b.conditions.filter((c) => c.severity === "ACTION").map((c) => c.text)).slice(0, 5);
  if (steps.length || managerActions.length) {
    parts.push(["**Siguientes pasos**", ...steps.map((a) => `- ${a.owner === "CEO" ? "CEO" : AGENT_NAME[a.owner]}: ${a.action}`), ...managerActions.map((t) => `- ${t}`)].join("\n"));
  }

  if (parts.length === 0) {
    parts.push("Puedo desplegar el enjambre sobre un nicho («investiga el nicho de accesorios para mascotas en USA y Europa»), analizar un producto con los 6 agentes («analiza los contenedores de silicona y prepárame el escandallo»), darte el briefing del día, el estado del pipeline o recordar criterios («recuerda que el margen mínimo es 35 %»).");
  }
  return parts.join("\n\n");
}

/** Region of a marketplace id (AMAZON_DE → EU, WALMART_US → US, AMAZON_UK → UK). */
export const regionOf = (m: string): "US" | "EU" | "UK" => (m.endsWith("_US") ? "US" : m.endsWith("_UK") ? "UK" : "EU");
