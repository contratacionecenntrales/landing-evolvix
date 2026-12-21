/**
 * El Cerebro (policy `evolvix-brain-2026.12`): the goal-seeking loop that runs the company towards one objective,
 * a profitable first investment.
 *
 * Every autopilot cycle it:
 * 1. perceives the state of the business (the Director's plan, risk control, data quality, suppliers, the bench of candidates);
 * 2. measures the objective as weighted key results and finds the bottleneck (the biggest weighted gap: theory of constraints);
 * 3. remembers what its earlier orders did: an order "worked" when the key result it targeted improved by the next cycle,
 *    and each kind of order keeps a success rate shrunk towards a prior (few observations never dominate);
 * 4. decides: every gap proposes orders to a department; priority = weighted gap × learned success rate;
 * 5. commands the autopilot: the top orders become cycle actions (missions, team reviews, review mining, re-evaluations,
 *    re-planning, supplier outreach), within the same caps (spend, missions in flight); what only a person can do is listed apart.
 *
 * It never pays, publishes or signs, and it never invents data: a gap that needs a document (a freight quote, the HTS code)
 * becomes an order for a person. Pure: facts and clock injected; same facts and memory, same thought.
 */
import type { AutopilotAction, AutopilotPlan } from "./autopilot.js";
import type { DirectorStatus } from "./director.js";
import type { DataLevel, RigorStatus } from "./rigor.js";

export const BRAIN_POLICY = {
  version: "evolvix-brain-2026.12",
  objective: "Que la primera inversión sea rentable: ROI tras PPC ≥ 30 % en el escenario base, sin pérdidas en el conservador, caja de vuelta en ≤ 240 días y el riesgo bajo control.",
  targets: { baseRoi: 0.3, paybackDays: 240, dataScore: 0.85, quotes: 2, bench: 3 },
  /** Weight of each key result in the objective (sum 100): what moves the money first. */
  weights: { CANDIDATE: 20, PROFIT: 18, DOWNSIDE: 15, RISK: 15, DATA: 10, QUOTES: 10, BENCH: 7, REVIEWS: 5 },
  learning: {
    /** Prior success rate of an order kind before it was ever measured, and its weight in observations. */
    prior: 0.5, priorWeight: 3,
    /** A key result "improved" when its progress rose by more than this between two cycles. */
    minDelta: 0.005,
    /** Cycles of memory read. */
    memory: 40,
  },
  /** Orders the brain adds to one cycle at most (on top of the autopilot's own plan). */
  maxOrdersPerCycle: 4,
  /** Gates of its own orders (the autopilot's caps still apply). */
  missionEveryHours: 6,
  replanEveryHours: 6,
  reevaluateAfterDays: 3,
} as const;

type Widen<T> = T extends string ? string : T extends number ? number : T extends boolean ? boolean
  : T extends readonly (infer U)[] ? readonly Widen<U>[] : T extends object ? { -readonly [K in keyof T]: Widen<T[K]> } : T;
export type BrainPolicy = Widen<typeof BRAIN_POLICY>;

export type KrKey = "CANDIDATE" | "PROFIT" | "DOWNSIDE" | "RISK" | "DATA" | "QUOTES" | "BENCH" | "REVIEWS";
export type BrainExec = "MISSION" | "REVIEW" | "MINE_REVIEWS" | "REEVALUATE" | "REPLAN" | "OUTREACH";
export type BrainOrderKind = BrainExec | "HUMAN";

export interface BrainFacts {
  now: string;
  mode: "LIVE" | "SANDBOX";
  paused: boolean;
  /** The Director's latest plan (null = never planned). */
  plan: null | {
    status: DirectorStatus;
    productId: string | null;
    name: string | null;
    evaluationId: string | null;
    evaluatedAt: string | null;
    baseRoi: number | null;
    baseProfitEur: number | null;
    conservativeProfitEur: number | null;
    paybackDay: number | null;
    rigorStatus: RigorStatus | null;
    dataScore: number | null;
    weakData: Array<{ key: string; label: string; level: DataLevel; improve: string | null }>;
    teamReviewed: boolean;
    vetoed: boolean;
    qualifiedTop5: boolean;
    hasReviews: boolean;
    /** What keeps the plan CONDICIONAL (the Director's conditions). */
    conditions?: string[];
  };
  /** Candidates behind the chosen one: products passing every Top 5 filter today, PASS among the active ones. */
  bench: { qualified: number; pass: number; active: number };
  /** The chosen product's supplier work. */
  suppliers: { quotes: number; shortlisted: number; contacted: number; replied: number; channel: boolean };
  missions: { inFlight: boolean; lastAt: string | null; query: string | null };
  lastReplanAt: string | null;
  reviewMiningAvailable: boolean;
  spendBlocked: { llm: boolean; scrapers: boolean };
  /** Earlier thoughts, newest first. */
  memory: BrainMemory[];
}

export interface BrainMemory {
  at: string;
  progress: Partial<Record<KrKey, number>>;
  /** Orders that ran in that cycle (their action succeeded). */
  executed: Array<{ kind: BrainExec; kr: KrKey }>;
}

export interface KeyResult {
  key: KrKey;
  label: string;
  department: string;
  value: string;
  target: string;
  progress: number;
  weight: number;
  /** weight × (1 − progress): what is missing, in objective points. */
  gap: number;
  why: string;
}

export interface BrainOrder {
  key: string;
  kind: BrainOrderKind;
  kr: KrKey;
  department: string;
  agent: string;
  title: string;
  why: string;
  /** Priority 0-100: weighted gap × learned success rate. */
  priority: number;
  status: "ORDENADA" | "ESPERA" | "PERSONA";
  /** Why it waits (status ESPERA). */
  hold: string | null;
  target: { productId: string; evaluationId: string; name: string } | { query: string } | null;
}

export interface LearnedSkill {
  kind: BrainExec;
  label: string;
  tried: number;
  improved: number;
  /** Shrunk success rate (prior + observations). */
  rate: number;
}

export interface Thought { stage: "PERCIBE" | "DIAGNOSTICA" | "RECUERDA" | "DECIDE" | "ORDENA" | "PERSONA"; text: string }

export interface BrainThought {
  policyVersion: string;
  at: string;
  objective: string;
  /** Progress towards the objective, 0-100. */
  progress: number;
  /** Change since the previous thought (points), null without memory. */
  delta: number | null;
  krs: KeyResult[];
  constraint: KeyResult | null;
  orders: BrainOrder[];
  learning: LearnedSkill[];
  thoughts: Thought[];
}

const KIND_LABEL: Record<BrainOrderKind, string> = {
  MISSION: "Misión de los scouts", REVIEW: "Revisión del equipo (Jarvis + 6 agentes)", MINE_REVIEWS: "Minería de reseñas de la competencia",
  REEVALUATE: "Re-evaluación del Gatekeeper", REPLAN: "Top 5 y plan del Director de nuevo", OUTREACH: "Contacto con fábricas", HUMAN: "Persona",
};
const DEPT: Record<BrainOrderKind, { department: string; agent: string }> = {
  MISSION: { department: "Inteligencia de mercado", agent: "Scouts (TikTok, Meta, Alibaba, arbitraje, Hunter)" },
  REVIEW: { department: "Jarvis + Producto y Crecimiento", agent: "Jarvis con Sourcing, CFO, Compliance, Listing, Media Buyer y Hunter" },
  MINE_REVIEWS: { department: "Producto", agent: "Minero de reseñas (Apify)" },
  REEVALUATE: { department: "Gatekeeper", agent: "Gatekeeper de 12 puntos" },
  REPLAN: { department: "Plataforma y Dirección", agent: "Analista Top 5 y Director de Proyecto" },
  OUTREACH: { department: "Importación", agent: "Agente de Contacto con Proveedores" },
  HUMAN: { department: "Persona", agent: "CEO o profesional con licencia" },
};

const HOUR = 3_600_000;
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const r4 = (x: number) => Math.round(x * 10000) / 10000;
const pct = (x: number) => `${(x * 100).toFixed(1).replace(".", ",")} %`;
const eur = (x: number) => `${Math.round(x).toLocaleString("es-ES")} €`;

/** Key results of the objective, measured from the facts. */
/** Lower-cases only the first letter (keeps names such as Jarvis or MOQ). */
const lcFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

export function keyResults(f: BrainFacts, policy: BrainPolicy = BRAIN_POLICY): KeyResult[] {
  const t = policy.targets;
  const p = f.plan;
  const w = policy.weights as Record<KrKey, number>;
  const kr = (key: KrKey, label: string, department: string, value: string, target: string, progress: number, why: string): KeyResult => {
    const pr = r4(clamp01(progress));
    return { key, label, department, value, target, progress: pr, weight: w[key], gap: r4(w[key] * (1 - pr)), why };
  };
  const statusProgress: Record<DirectorStatus, number> = { LISTO: 1, CONDICIONAL: 0.6, ESPERAR: 0.25, SIN_CANDIDATOS: 0 };
  const out: KeyResult[] = [];
  out.push(kr("CANDIDATE", "Producto elegido y listo", "Dirección", p ? `${p.name ?? "ninguno"} · plan ${p.status}` : "sin plan", "plan LISTO",
    p ? statusProgress[p.status] * (p.vetoed ? 0.5 : 1) : 0,
    !p ? "El Director aún no ha planificado." : p.status === "LISTO" ? "El plan cumple todas las condiciones." : `Plan ${p.status}${p.vetoed ? " y vetado por el equipo" : ""}.`));
  const roi = p?.baseRoi ?? null;
  out.push(kr("PROFIT", "Beneficio en el escenario base", "Finanzas", roi === null ? "sin dato" : `ROI ${pct(roi)}${p?.baseProfitEur != null ? ` · ${eur(p.baseProfitEur)}` : ""}`,
    `ROI ≥ ${pct(t.baseRoi)}`, roi === null ? 0 : roi / t.baseRoi, roi === null ? "Sin escenario base." : roi >= t.baseRoi ? "Supera el objetivo de rentabilidad." : "Por debajo del objetivo: hay que bajar el coste o cambiar de producto."));
  const cons = p?.conservativeProfitEur ?? null;
  const payback = p?.paybackDay ?? null;
  const consProgress = cons === null ? 0 : cons >= 0 ? 1 : clamp01(1 + cons / Math.max(1, Math.abs(p?.baseProfitEur ?? 1)));
  const payProgress = payback === null ? (p ? 0.3 : 0) : payback <= t.paybackDays ? 1 : clamp01(t.paybackDays / payback);
  out.push(kr("DOWNSIDE", "Caso malo sin pérdidas y caja que vuelve", "Finanzas",
    cons === null ? "sin dato" : `conservador ${cons >= 0 ? "+" : ""}${eur(cons)} · caja ${payback === null ? "no vuelve en el horizonte" : `día ${payback}`}`,
    `≥ 0 € y ≤ ${t.paybackDays} días`, (consProgress + payProgress) / 2,
    cons === null ? "Sin escenario conservador." : cons < 0 ? "El escenario conservador pierde dinero." : payback !== null && payback > t.paybackDays ? "La caja tarda demasiado en volver." : "Aguanta el caso malo."));
  const rs = p?.rigorStatus ?? null;
  out.push(kr("RISK", "Riesgo bajo control", "Control de riesgo", rs ?? "sin revisar", "OK", rs === "OK" ? 1 : rs === "ATENCION" ? 0.6 : rs === "BLOQUEA" ? 0 : 0.2,
    rs === "BLOQUEA" ? "Un imprevisto hace perder el escenario base." : rs === "ATENCION" ? "Hay avisos del control de riesgo." : rs === "OK" ? "Pasa el estrés de 7 imprevistos y 128 combinaciones." : "El plan no tiene control de riesgo."));
  const ds = p?.dataScore ?? null;
  out.push(kr("DATA", "Calidad de los datos del dinero", "Datos", ds === null ? "sin dato" : pct(ds), `≥ ${pct(t.dataScore)}`, ds === null ? 0 : ds / t.dataScore,
    ds === null ? "Sin medir." : `Datos débiles: ${(p?.weakData ?? []).filter((d) => d.level !== "MEDIDO").map((d) => d.label).join(", ") || "ninguno"}.`));
  const q = f.suppliers.quotes;
  out.push(kr("QUOTES", "Cotizaciones reales de fábrica", "Importación", `${q} cotización(es) · ${f.suppliers.contacted} fábrica(s) contactada(s)`, `≥ ${t.quotes}`,
    p?.productId ? q / t.quotes : 0, q >= t.quotes ? "El coste está medido con cotizaciones reales." : "El coste aún es el tecleado en el formulario."));
  out.push(kr("BENCH", "Candidatos de reserva", "Inteligencia de mercado", `${f.bench.qualified} superan el Top 5 · ${f.bench.pass} PASS de ${f.bench.active} activos`, `≥ ${t.bench} que superen el Top 5`,
    f.bench.qualified / t.bench, f.bench.qualified >= t.bench ? "Hay alternativas si el elegido cae." : "Si el elegido cae, no hay a quién pasar: hay que investigar más."));
  out.push(kr("REVIEWS", "Defectos de la competencia conocidos", "Producto", p?.hasReviews ? "minados" : "sin minar", "minados", p?.hasReviews ? 1 : 0,
    p?.hasReviews ? "El producto corrige lo que la competencia hace mal." : "Sin reseñas 1-3★ no sabemos qué mejorar ni qué prometer."));
  return out;
}

/** What earlier orders did to the key results they targeted (current progress closes the last open cycle). */
export function learnSkills(memory: BrainMemory[], current: Partial<Record<KrKey, number>>, policy: BrainPolicy = BRAIN_POLICY): LearnedSkill[] {
  const kinds: BrainExec[] = ["OUTREACH", "MISSION", "REVIEW", "MINE_REVIEWS", "REEVALUATE", "REPLAN"];
  const stats = new Map<BrainExec, { tried: number; improved: number }>(kinds.map((k) => [k, { tried: 0, improved: 0 }]));
  const timeline = [{ progress: current, executed: [] as BrainMemory["executed"] }, ...memory.slice(0, policy.learning.memory)];
  for (let i = 1; i < timeline.length; i++) {
    const before = timeline[i]!;
    const after = timeline[i - 1]!;
    const seen = new Set<string>();
    for (const o of before.executed) {
      const key = `${o.kind}:${o.kr}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const a = after.progress[o.kr];
      const b = before.progress[o.kr];
      if (a === undefined || b === undefined) continue;
      const s = stats.get(o.kind)!;
      s.tried += 1;
      // already at the target: holding it counts as working
      if (a - b > policy.learning.minDelta || (b >= 1 && a >= 1)) s.improved += 1;
    }
  }
  const { prior, priorWeight } = policy.learning;
  return kinds.map((k) => {
    const s = stats.get(k)!;
    return { kind: k, label: KIND_LABEL[k], tried: s.tried, improved: s.improved, rate: r4((s.improved + prior * priorWeight) / (s.tried + priorWeight)) };
  });
}

type Draft = Omit<BrainOrder, "priority" | "status" | "hold" | "department" | "agent"> & { exec: boolean };

/** Orders each gap proposes (before gating and ranking). */
function proposals(f: BrainFacts, krs: KeyResult[], policy: BrainPolicy): Draft[] {
  const p = f.plan;
  const gap = (k: KrKey) => krs.find((x) => x.key === k)!.progress < 1;
  const product = p?.productId && p.evaluationId && p.name ? { productId: p.productId, evaluationId: p.evaluationId, name: p.name } : null;
  const out: Draft[] = [];
  const add = (kind: BrainOrderKind, kr: KrKey, title: string, why: string, target: BrainOrder["target"] = null) =>
    out.push({ key: `${kind}:${kr}${target && "productId" in target ? `:${target.productId}` : ""}`, kind, kr, title, why, target, exec: kind !== "HUMAN" });
  const mission = f.missions.query ? { query: f.missions.query } : null;

  if (gap("CANDIDATE")) {
    if (!p || p.status === "SIN_CANDIDATOS" || p.status === "ESPERAR") {
      add("MISSION", "CANDIDATE", "Buscar productos nuevos para invertir", "No hay un producto que el Director pueda planificar.", mission);
      add("REPLAN", "CANDIDATE", "Recalcular el Top 5 y el plan del Director", "Con lo evaluado desde el último plan puede salir un candidato.");
    } else if (product && !p.teamReviewed) add("REVIEW", "CANDIDATE", `Que el equipo revise ${product.name}`, "Sin revisión del equipo el plan se queda CONDICIONAL.", product);
    else if (p.vetoed) add("REPLAN", "CANDIDATE", "Pasar al siguiente candidato", "El equipo vetó el producto elegido.");
    else if (product && p.status === "CONDICIONAL") {
      const conds = p.conditions ?? [];
      const moq = conds.find((c) => /MOQ|m[ií]nimo/i.test(c));
      if (moq) add("OUTREACH", "CANDIDATE", `Negociar el MOQ y el precio de ${product.name} con las fábricas`, `Condición del plan: ${moq}`, product);
      for (const c of conds.filter((x) => x !== moq && !/^Control de riesgo/i.test(x)).slice(0, 2))
        out.push({ key: `HUMAN:CANDIDATE:${c.slice(0, 40)}`, kind: "HUMAN", kr: "CANDIDATE", title: c.replace(/\.$/, ""), why: "Condición del plan del Director que no se resuelve por API.", target: null, exec: false });
      if (!moq && !conds.length) add("REPLAN", "CANDIDATE", "Recalcular el plan del Director", "El plan sigue CONDICIONAL.");
    }
  }
  if (gap("PROFIT") && product) {
    add("OUTREACH", "PROFIT", `Buscar un coste de fábrica más bajo para ${product.name}`, "Cada dólar menos de coste sube el ROI del lote entero.", product);
    add("REPLAN", "PROFIT", "Comparar con los demás candidatos", "Otro producto puede rendir más con el mismo presupuesto.");
  }
  if (gap("DOWNSIDE") && product) {
    add("OUTREACH", "DOWNSIDE", "Cerrar un precio de fábrica que aguante el caso malo", "Un coste más bajo es lo único que mejora el escenario conservador sin depender de las ventas.", product);
    add("MISSION", "DOWNSIDE", "Vigilar el mercado del producto", "Precios y competidores nuevos mueven el caso malo.", mission);
  }
  if (gap("RISK") && product) {
    if (!p?.teamReviewed) add("REVIEW", "RISK", `Revisión de riesgo de ${product.name} por el equipo`, "Compliance, CFO y Sourcing revisan lo que el control de riesgo marca.", product);
    add("OUTREACH", "RISK", "Fijar el coste con cotizaciones reales", "El coste de fábrica es uno de los imprevistos más caros.", product);
  }
  if (gap("DATA") && p) {
    for (const d of p.weakData.filter((x) => x.level !== "MEDIDO")) {
      if (d.key === "COST" && product) add("OUTREACH", "DATA", "Medir el coste de fábrica", `${d.label}: ${d.level}.`, product);
      else if (d.key === "REVIEWS" && product) add("MINE_REVIEWS", "DATA", `Minar las reseñas 1-3★ de la competencia de ${product.name}`, `${d.label}: ${d.level}.`, product);
      else if (d.key === "FREIGHT" || d.key === "DUTY" || d.key === "DEMAND" || d.key === "CPC" || d.key === "FEES")
        out.push({ key: `HUMAN:DATA:${d.key}`, kind: "HUMAN", kr: "DATA", title: d.improve ?? `Aportar ${d.label.toLowerCase()}`, why: `${d.label}: ${d.level}. No llega por API: no se inventa.`, target: null, exec: false });
    }
  }
  if (gap("QUOTES") && product) {
    add("OUTREACH", "QUOTES", `Pedir cotización a las fábricas de ${product.name}`, `${f.suppliers.quotes} de ${policy.targets.quotes} cotizaciones reales.`, product);
    if (!f.suppliers.channel) out.push({ key: "HUMAN:QUOTES:CHANNEL", kind: "HUMAN", kr: "QUOTES", title: "Conectar el canal de envío a proveedores (EVOLVIX_OUTREACH_WEBHOOK_URL)", why: "Alibaba y AliExpress no tienen API de mensajes para compradores: sin canal, las solicitudes quedan preparadas y no salen.", target: null, exec: false });
  }
  if (gap("BENCH")) {
    add("MISSION", "BENCH", "Investigar nichos para tener reserva", `${f.bench.qualified} de ${policy.targets.bench} candidatos de reserva.`, mission);
    if (product && p?.evaluatedAt && new Date(f.now).getTime() - new Date(p.evaluatedAt).getTime() >= policy.reevaluateAfterDays * 24 * HOUR)
      add("REEVALUATE", "BENCH", `Re-evaluar ${product.name} con la fecha y la política de hoy`, `Evaluación del ${p.evaluatedAt.slice(0, 10)}.`, product);
  }
  if (gap("REVIEWS") && product) add("MINE_REVIEWS", "REVIEWS", `Minar las reseñas 1-3★ de la competencia de ${product.name}`, "Sin defectos minados no hay promesa de producto.", product);
  return out;
}

/** Why an executable order cannot run this cycle (null = it runs). */
function gate(o: Draft, f: BrainFacts, policy: BrainPolicy, taken: Set<string>): string | null {
  const now = new Date(f.now).getTime();
  const since = (iso: string | null) => (iso ? (now - new Date(iso).getTime()) / HOUR : Infinity);
  if (f.paused) return "Piloto automático en pausa: el Cerebro piensa pero no manda.";
  switch (o.kind) {
    case "MISSION":
      if (!o.target) return "Sin una pregunta de investigación grabada para este mercado (en SANDBOX solo responden los nichos grabados).";
      if (f.spendBlocked.scrapers) return "Tope diario de scrapers alcanzado.";
      if (f.missions.inFlight) return "Ya hay una misión del enjambre en curso.";
      if (since(f.missions.lastAt) < policy.missionEveryHours) return `Una misión cada ${policy.missionEveryHours} h como mucho.`;
      return taken.has("MISSION") ? "Ya ordené una misión en este ciclo." : null;
    case "REVIEW":
      if (f.spendBlocked.llm) return "Tope diario de la IA alcanzado.";
      if (taken.has("REEVALUATE")) return "Espera a la re-evaluación de este ciclo.";
      return taken.has("REVIEW") ? "Ya ordené una revisión en este ciclo." : null;
    case "MINE_REVIEWS":
      if (!f.reviewMiningAvailable) return "Minería de reseñas sin configurar (APIFY_AMAZON_REVIEWS_ACTOR).";
      if (f.spendBlocked.scrapers) return "Tope diario de scrapers alcanzado.";
      return taken.has("MINE_REVIEWS") ? "Ya ordené la minería en este ciclo." : null;
    case "REEVALUATE":
      return taken.has("REEVALUATE") ? "Ya ordené la re-evaluación en este ciclo." : taken.has("REVIEW") ? "Espera a la revisión del equipo." : null;
    case "REPLAN":
      if (since(f.lastReplanAt) < policy.replanEveryHours) return `El plan se recalculó hace menos de ${policy.replanEveryHours} h.`;
      return taken.has("REPLAN") ? "Ya ordené recalcular el plan." : null;
    case "OUTREACH":
      return null; // runs every cycle; the brain puts it first
    default:
      return null;
  }
}

/** One thought: perceive, diagnose, remember, decide, command. */
export function brainThink(f: BrainFacts, policy: BrainPolicy = BRAIN_POLICY): BrainThought {
  const krs = keyResults(f, policy);
  const total = krs.reduce((s, k) => s + k.weight, 0);
  const progress = Math.round((krs.reduce((s, k) => s + k.weight * k.progress, 0) / total) * 1000) / 10;
  const current = Object.fromEntries(krs.map((k) => [k.key, k.progress])) as Record<KrKey, number>;
  const prev = f.memory[0];
  const prevProgress = prev ? krs.reduce((s, k) => s + k.weight * (prev.progress[k.key] ?? 0), 0) / total * 100 : null;
  const learning = learnSkills(f.memory, current, policy);
  const rate = (k: BrainOrderKind) => (k === "HUMAN" ? 1 : learning.find((l) => l.kind === k)!.rate);
  const gapOf = (k: KrKey) => krs.find((x) => x.key === k)!.gap;
  const constraint = [...krs].filter((k) => k.gap > 0).sort((a, b) => b.gap - a.gap || a.key.localeCompare(b.key))[0] ?? null;

  // rank: weighted gap × learned success rate; the same order for two key results keeps the strongest reason and sums the pull
  const drafts = proposals(f, krs, policy);
  const merged = new Map<string, Draft & { pull: number; krs: KrKey[] }>();
  for (const d of drafts) {
    const id = d.kind === "HUMAN" ? d.key : `${d.kind}:${d.target && "productId" in d.target ? d.target.productId : "-"}`;
    const pull = gapOf(d.kr);
    const m = merged.get(id);
    if (!m) merged.set(id, { ...d, key: id, pull, krs: [d.kr] });
    else {
      m.krs.push(d.kr);
      if (pull > m.pull) Object.assign(m, { kr: d.kr, title: d.title, why: d.why });
      m.pull += pull;
    }
  }
  const maxPull = total;
  const ranked = [...merged.values()]
    .map((d) => ({ ...d, priority: Math.round(Math.min(100, (d.pull / maxPull) * 100 * 2.5 * rate(d.kind)) * 10) / 10 }))
    .sort((a, b) => b.priority - a.priority || a.key.localeCompare(b.key));

  const taken = new Set<string>();
  let commanded = 0;
  const orders: BrainOrder[] = ranked.map((d) => {
    const base = { key: d.key, kind: d.kind, kr: d.kr, ...DEPT[d.kind], title: d.title, why: d.krs.length > 1 ? `${d.why} Ayuda también a: ${[...new Set(d.krs)].filter((k) => k !== d.kr).map((k) => lcFirst(krs.find((x) => x.key === k)!.label)).join(", ")}.` : d.why, priority: d.priority, target: d.target };
    if (!d.exec) return { ...base, status: "PERSONA" as const, hold: null };
    const hold = gate(d, f, policy, taken) ?? (commanded >= policy.maxOrdersPerCycle ? `Como mucho ${policy.maxOrdersPerCycle} órdenes por ciclo.` : null);
    if (hold) return { ...base, status: "ESPERA" as const, hold };
    taken.add(d.kind);
    commanded += 1;
    return { ...base, status: "ORDENADA" as const, hold: null };
  });

  // thoughts in plain language (deterministic)
  const p = f.plan;
  const thoughts: Thought[] = [];
  thoughts.push({ stage: "PERCIBE", text: p
    ? `Producto del Director: ${p.name ?? "ninguno"} (plan ${p.status}). ROI base ${p.baseRoi === null ? "sin dato" : pct(p.baseRoi)}, caso conservador ${p.conservativeProfitEur === null ? "sin dato" : eur(p.conservativeProfitEur)}, control de riesgo ${p.rigorStatus ?? "sin revisar"}, datos al ${p.dataScore === null ? "—" : pct(p.dataScore)}. ${f.suppliers.quotes} cotización(es) real(es), ${f.suppliers.contacted} fábrica(s) contactada(s). ${f.bench.qualified} candidato(s) superan hoy el Top 5.`
    : `Aún no hay plan del Director. ${f.bench.pass} producto(s) PASS de ${f.bench.active} activos.` });
  thoughts.push({ stage: "DIAGNOSTICA", text: `Avance hacia el objetivo: ${progress.toFixed(1).replace(".", ",")}/100${prevProgress !== null ? ` (${progress - prevProgress >= 0 ? "+" : ""}${(progress - prevProgress).toFixed(1).replace(".", ",")} desde el último ciclo)` : ""}. ${constraint ? `Cuello de botella: ${lcFirst(constraint.label)} (${pct(constraint.progress)} · faltan ${constraint.gap.toFixed(1).replace(".", ",")} puntos). ${constraint.why}` : "Todos los resultados clave en su objetivo: toca ejecutar el plan (pagar y publicar es de una persona)."}` });
  const measured = learning.filter((l) => l.tried > 0).sort((a, b) => b.rate - a.rate);
  thoughts.push({ stage: "RECUERDA", text: measured.length
    ? `Lo aprendido: ${measured.map((l) => `${lcFirst(l.label)} mejoró su objetivo ${l.improved} de ${l.tried} ${l.tried === 1 ? "vez" : "veces"}`).join("; ")}. Priorizo lo que funciona.`
    : "Sin memoria aún: empiezo con la misma confianza en cada tipo de orden y mediré qué funciona." });
  const top = orders.filter((o) => o.status !== "PERSONA").slice(0, 3);
  thoughts.push({ stage: "DECIDE", text: top.length ? `Para mover el cuello de botella: ${top.map((o, i) => `${i + 1}) ${o.title} (prioridad ${o.priority.toFixed(0)})`).join(" ")}.` : "No hay nada que el sistema pueda hacer solo ahora mismo." });
  const sent = orders.filter((o) => o.status === "ORDENADA");
  thoughts.push({ stage: "ORDENA", text: sent.length ? `Órdenes de este ciclo: ${sent.map((o) => `${o.department} → ${o.title}`).join(" · ")}.` : `Ninguna orden sale este ciclo${orders.find((o) => o.status === "ESPERA") ? `: ${orders.find((o) => o.status === "ESPERA")!.hold}` : "."}` });
  const human = orders.filter((o) => o.status === "PERSONA");
  if (human.length) thoughts.push({ stage: "PERSONA", text: `Necesito a una persona para: ${human.map((o) => o.title.replace(/\.$/, "")).join(" · ")}.` });

  return {
    policyVersion: policy.version, at: f.now, objective: policy.objective, progress,
    delta: prevProgress === null ? null : Math.round((progress - prevProgress) * 10) / 10,
    krs, constraint, orders, learning, thoughts,
  };
}

/** Turns the brain's orders into cycle actions: its orders go first; an equivalent action already planned is tagged, not repeated. */
export function commandPlan(plan: AutopilotPlan, thought: BrainThought): { plan: AutopilotPlan; commanded: Array<{ order: string; action: number }> } {
  if (plan.skipped) return { plan, commanded: [] };
  const actions = [...plan.actions];
  const front: AutopilotAction[] = [];
  const commanded: Array<{ order: string; action: number }> = [];
  const notes = [...plan.notes];
  const tag = <T extends AutopilotAction>(a: T, o: BrainOrder): T => ({ ...a, brain: o.key, reason: `Cerebro · ${o.title}: ${a.reason}` });
  for (const o of thought.orders.filter((x) => x.status === "ORDENADA" && x.kind !== "OUTREACH")) {
    const t = o.target;
    const same = (a: AutopilotAction) =>
      (o.kind === "MISSION" && a.kind === "MISSION" && !a.squad) || (o.kind === "REPLAN" && a.kind === "WINNERS")
      || (t && "productId" in t && (a.kind === o.kind) && "productId" in a && a.productId === t.productId);
    const i = actions.findIndex(same);
    if (i >= 0) { front.push(tag(actions.splice(i, 1)[0]!, o)); continue; }
    if (o.kind === "MISSION" && t && "query" in t) front.push({ kind: "MISSION", query: t.query, theme: -1, reason: `Cerebro · ${o.title}: ${o.why}`, director: true, brain: o.key });
    else if (o.kind === "REPLAN") front.push({ kind: "WINNERS", date: plan.localDate, reason: `Cerebro · ${o.title}: ${o.why}`, brain: o.key });
    else if (t && "productId" in t && (o.kind === "REVIEW" || o.kind === "MINE_REVIEWS" || o.kind === "REEVALUATE")) {
      // a review or re-evaluation of the same product already planned by the autopilot would collide: the brain's goes first, the other waits
      const clash = actions.findIndex((a) => "productId" in a && a.productId === t.productId);
      if (clash >= 0) { notes.push(`Cerebro: ${actions[clash]!.kind} de ${t.name} espera al siguiente ciclo (el Cerebro ordenó ${o.kind}).`); actions.splice(clash, 1); }
      front.push({ kind: o.kind, ...t, reason: `Cerebro · ${o.title}: ${o.why}`, ...(o.kind === "REVIEW" ? { director: true } : {}), brain: o.key } as AutopilotAction);
    }
  }
  // the brain's actions keep the autopilot's sequence rules: re-evaluations and review mining before Top 5, Top 5 before reviews
  const rank: Record<AutopilotAction["kind"], number> = { MISSION: 0, REEVALUATE: 1, MINE_REVIEWS: 2, WINNERS: 3, REVIEW: 4 };
  const all = [...front.map((a) => ({ a, brain: 0 })), ...actions.map((a) => ({ a, brain: 1 }))]
    .map((x, i) => ({ ...x, i }))
    .sort((x, y) => rank[x.a.kind] - rank[y.a.kind] || x.brain - y.brain || x.i - y.i)
    .map((x) => x.a);
  // one mission per cycle at most
  const seenMission = { v: false };
  const final = all.filter((a) => (a.kind !== "MISSION" ? true : seenMission.v ? false : (seenMission.v = true)));
  for (const a of all) if (a.kind === "MISSION" && a.squad && !final.includes(a)) notes.push(`Equipo de ${a.squad}: espera al siguiente ciclo (el Cerebro ordenó otra misión).`);
  final.forEach((a, i) => { if (a.brain) commanded.push({ order: a.brain, action: i }); });
  return { plan: { ...plan, actions: final, notes }, commanded };
}
