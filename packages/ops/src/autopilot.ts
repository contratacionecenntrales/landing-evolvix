/**
 * F15 · Empresa en piloto automático (policy `evolvix-autopilot-2026.12`).
 *
 * The company works on its own: every cycle the scouts look for niches (a swarm mission on a rotating theme),
 * the Gatekeeper re-evaluates the active products whose evaluation got old (today's date, policy in force) and
 * Jarvis reviews the evaluated products with the six department agents, leaving a proposal for the CEO.
 *
 * What costs money or cannot be undone is never done here: approving a product, ordering inventory, publishing a
 * listing or changing the policy go to the CEO's inbox (`ceoInbox`). Jarvis proposes, the CEO decides.
 *
 * F16: when the CEO delegated the decisions, the delegated CEO (`delegation.ts`, fixed rules) decides the inbox items the
 * system can decide; paying, publishing and putting keys on the server stay with a person.
 *
 * Pure: the facts and the clock are injected; same facts, same plan.
 */
import { OPS_POLICY } from "./policy.js";
import { squadPlan, SQUADS_POLICY, type SquadFact, type SquadScoutMarket } from "./squads.js";
import { MAINTENANCE_POLICY } from "./maintenance.js";
import type { MarketKey } from "./markets.js";
import type { DirectorOrders } from "./director-team.js";

export const AUTOPILOT_POLICY = {
  version: "evolvix-autopilot-2026.12.1", // .1: review mining of competitors (mejora 3)
  /** How often the worker runs a cycle (minutes). */
  cycleEveryMinutes: 30, // F17: day and night (was 60)
  /** One swarm mission at most this often (scraper credits in LIVE). */
  missionEveryHours: 12, // F17: two missions a day (was 24)
  /**
   * Rotating research themes (the CEO edits them in Configuración). In SANDBOX only the recorded niches answer:
   * a theme without recordings fails explicitly, never with invented data.
   */
  defaultThemes: [
    "Investiga el nicho de accesorios para mascotas en USA y Europa",
    "Investiga el nicho de utensilios de cocina en USA y Europa",
  ] as readonly string[],
  /** Active products whose latest evaluation is older than this are re-evaluated (markets and policy move). */
  reevaluateAfterDays: 7,
  maxReevaluationsPerCycle: 10,
  /** Mejora 3 · products without review data whose competitors' reviews are mined per cycle (scraper items in LIVE). */
  maxReviewMiningPerCycle: 1,
  /** Pipeline stages the autopilot works on (decided, launched, rejected or archived products are left alone). */
  activeStages: ["DISCOVERED", "SCREENING", "REVIEW"] as readonly string[],
  /** Verdicts worth the six agents (a REJECT already has its answer). */
  reviewVerdicts: ["PASS", "REVIEW"] as readonly string[],
  /** Jarvis reviews with the six agents: LLM usage in LIVE, so capped per cycle and per day. */
  maxReviewsPerCycle: 2,
  maxReviewsPerDay: 12, // F17 (was 8)
  /** The order Jarvis receives (focused on the evaluation): it names the six departments so all of them work. */
  reviewMessage:
    "Analiza este producto con todo el equipo: demanda y competencia, proveedor y landed, compliance y certificaciones, " +
    "listing y keywords, campaña PPC y afiliados, margen y caja. Propón una decisión.",
  /** Daily report: the first cycle from this local hour sends it (webhook in LIVE; always in the app). */
  reportHour: 7,
  /** F17 · the Analista Top 5 and the Arquitecto de marcas run in the first cycle of each local day from this hour. */
  winnersHour: 6,
  timezone: OPS_POLICY.schedule.timezone,
} as const;
type Widen<T> = T extends string ? string : T extends number ? number : T extends boolean ? boolean : T extends readonly unknown[] ? T : T extends object ? { readonly [K in keyof T]: Widen<T[K]> } : T;
/** The policy's shape with plain number/string values (tests and calibrated variants may change any value). */
export type AutopilotPolicy = Widen<typeof AUTOPILOT_POLICY>;
export type { Widen as PolicyWiden };

export interface AutopilotProductFact {
  productId: string;
  name: string;
  stage: string;
  evaluationId: string | null;
  verdict: string | null;
  totalScore: number | null;
  evaluatedAt: string | null;
  /** The evaluation keeps its input snapshot (it can be re-run). */
  reEvaluable: boolean;
  /** A Jarvis proposal already exists for this evaluation (any turn: the CEO's or the autopilot's). */
  proposed: boolean;
  /** The CEO already decided on this evaluation. */
  decided: boolean;
}

export interface AutopilotFacts {
  now: string;
  mode: "LIVE" | "SANDBOX";
  paused: boolean;
  themes: string[];
  /** Another cycle is still running (a cycle never overlaps another). */
  cycleRunning: boolean;
  /** Missions launched by the autopilot so far (the rotation index) and when the last one was. */
  autopilotMissions: number;
  lastMissionAt: string | null;
  /** Any swarm mission still queued or running (the CEO's or the autopilot's). */
  missionInFlight: boolean;
  /** Jarvis reviews the autopilot started in the last 24 h. */
  reviewsLast24h: number;
  products: AutopilotProductFact[];
  /** Local date (policy timezone) of the last daily report sent, YYYY-MM-DD. */
  lastReportDate: string | null;
  /** F17 · local date of the last Top 5 report; undefined = the runtime does not schedule it (pure tests of F15). */
  lastWinnersDate?: string | null;
  /** Mejora 8 · today's spend caps reached (spendStatus().blocked); undefined = no spend control. */
  spendBlocked?: { llm: boolean; scrapers: boolean };
  /** Mejora 3 · products whose last evaluation lacks review data (M08) and names competitor ASINs, not tried in the last days. */
  reviewMining?: Array<{ productId: string; evaluationId: string; name: string }>;
  /** Director de Proyecto · what it commissions for its product this cycle (`directorOrders`); undefined = no Director. */
  director?: DirectorOrders;
  /** Equipos por mercado · when each country's squad last went out; undefined = no squads (pure tests of F15). */
  squads?: SquadFact[];
}

/** `brain`: the key of the Cerebro's order that commanded (or prioritised) the action. */
export type AutopilotAction =
  | { kind: "MISSION"; query: string; theme: number; reason: string; director?: boolean; brain?: string; squad?: MarketKey; markets?: SquadScoutMarket[] }
  | { kind: "REEVALUATE"; productId: string; evaluationId: string; name: string; reason: string; brain?: string }
  | { kind: "MINE_REVIEWS"; productId: string; evaluationId: string; name: string; reason: string; brain?: string }
  | { kind: "REVIEW"; productId: string; evaluationId: string; name: string; reason: string; director?: boolean; brain?: string }
  | { kind: "WINNERS"; date: string; reason: string; brain?: string };

export interface AutopilotPlan {
  policyVersion: string;
  /** Null when the cycle runs; otherwise why nothing is done. */
  skipped: string | null;
  actions: AutopilotAction[];
  /** Why each kind of work was not scheduled this cycle (shown in Configuración). */
  notes: string[];
  /** Send the daily report at the end of this cycle. */
  dailyReport: boolean;
  /** Local date the report belongs to. */
  localDate: string;
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** Local date and hour of an instant in a time zone (Intl, deterministic for a given instant). */
export function localClock(iso: string, timeZone: string): { date: string; hour: number } {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" })
    .formatToParts(new Date(iso));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")) };
}

/** What one cycle does. Never decides for the CEO: it only investigates, evaluates and asks Jarvis for proposals. */
export function planAutopilotCycle(f: AutopilotFacts, policy: AutopilotPolicy = AUTOPILOT_POLICY): AutopilotPlan {
  const now = new Date(f.now).getTime();
  const local = localClock(f.now, policy.timezone);
  const base = { policyVersion: policy.version, localDate: local.date };
  if (f.paused) return { ...base, skipped: "Piloto automático en pausa (Configuración).", actions: [], notes: [], dailyReport: false };
  if (f.cycleRunning) return { ...base, skipped: "El ciclo anterior sigue en marcha.", actions: [], notes: [], dailyReport: false };

  const actions: AutopilotAction[] = [];
  const notes: string[] = [];

  // 1 · Scouts: a mission on the next theme of the rotation
  const themes = f.themes.map((t) => t.trim()).filter(Boolean);
  const due = !f.lastMissionAt || now - new Date(f.lastMissionAt).getTime() >= policy.missionEveryHours * HOUR;
  if (!themes.length) notes.push("Sin temas de investigación: añade al menos uno en Configuración.");
  else if (f.spendBlocked?.scrapers) notes.push("Tope diario de scrapers alcanzado: la misión espera a mañana (Configuración → Gasto).");
  else if (f.missionInFlight) notes.push("Hay una misión del enjambre en curso: la siguiente espera a que termine.");
  else if (!due) notes.push(`Misión del enjambre: una cada ${policy.missionEveryHours} h (la última fue ${f.lastMissionAt}).`);
  else {
    const theme = f.autopilotMissions % themes.length;
    actions.push({ kind: "MISSION", query: themes[theme]!, theme, reason: f.lastMissionAt ? `Han pasado ≥ ${policy.missionEveryHours} h desde la última misión.` : "Primera misión del piloto automático." });
  }

  // 1b · Director de Proyecto: the scouts watch its product's market (its own cadence; never two missions at once)
  const order = f.director;
  if (order) notes.push(...order.notes);
  if (order?.mission) {
    if (actions.some((a) => a.kind === "MISSION")) notes.push("Misión del Director: espera al siguiente ciclo (ya sale una misión en este).");
    else if (f.spendBlocked?.scrapers) notes.push("Tope diario de scrapers alcanzado: la misión del Director espera a mañana.");
    else if (f.missionInFlight) notes.push("Misión del Director: espera a que termine la misión en curso.");
    else actions.push({ kind: "MISSION", query: order.mission.query, theme: -1, reason: order.mission.reason, director: true });
  }

  // 1c · Equipos por mercado: one country's squad researches its market (focus markets more often; one mission per cycle)
  if (f.squads) {
    const sp = squadPlan({ now: f.now, themes, squads: f.squads, missionInFlight: f.missionInFlight, scrapersBlocked: Boolean(f.spendBlocked?.scrapers), otherMissionThisCycle: actions.some((a) => a.kind === "MISSION") });
    notes.push(...sp.notes);
    for (const n of sp.next) actions.push({ kind: "MISSION", query: n.query, theme: -1, reason: n.reason, squad: n.market, markets: n.scoutMarkets });
  }

  const active = f.products.filter((p) => policy.activeStages.includes(p.stage));

  // 2 · Gatekeeper: re-evaluate the active products whose evaluation got old (same input, today's date and policy)
  const staleBefore = now - policy.reevaluateAfterDays * DAY;
  const stale = active
    .filter((p) => p.evaluationId && p.reEvaluable && p.evaluatedAt && new Date(p.evaluatedAt).getTime() < staleBefore)
    .sort((a, b) => a.evaluatedAt!.localeCompare(b.evaluatedAt!) || a.productId.localeCompare(b.productId));
  for (const p of stale.slice(0, policy.maxReevaluationsPerCycle)) {
    actions.push({ kind: "REEVALUATE", productId: p.productId, evaluationId: p.evaluationId!, name: p.name, reason: `Evaluación del ${p.evaluatedAt!.slice(0, 10)}: más de ${policy.reevaluateAfterDays} días.` });
  }
  if (stale.length > policy.maxReevaluationsPerCycle) notes.push(`${stale.length - policy.maxReevaluationsPerCycle} evaluación(es) antiguas más esperan al siguiente ciclo.`);
  const reevaluating = new Set(stale.slice(0, policy.maxReevaluationsPerCycle).map((p) => p.productId));

  // 2a · Mejora 3 · competitors' 1–3★ reviews for M08 (a new evaluation with the defects found; the product waits a cycle for Jarvis)
  const toMine = (f.reviewMining ?? []).filter((p) => !reevaluating.has(p.productId));
  if (toMine.length && f.spendBlocked?.scrapers) notes.push(`Tope diario de scrapers alcanzado: ${toMine.length} producto(s) esperan las reseñas de la competencia.`);
  else {
    for (const p of toMine.slice(0, policy.maxReviewMiningPerCycle)) {
      actions.push({ kind: "MINE_REVIEWS", productId: p.productId, evaluationId: p.evaluationId, name: p.name, reason: "Sin reseñas de la competencia: M08 (diferenciación) no puntúa." });
      reevaluating.add(p.productId);
    }
    if (toMine.length > policy.maxReviewMiningPerCycle) notes.push(`${toMine.length - policy.maxReviewMiningPerCycle} producto(s) más esperan las reseñas de la competencia.`);
  }

  // 2b · F17 · Plataforma y Resultados: the day's Top 5 and brand plans, once a day, after the re-evaluations
  if (f.lastWinnersDate !== undefined) {
    if (f.lastWinnersDate === local.date) notes.push(`Top 5 y marcas de hoy (${local.date}) ya calculados.`);
    else if (local.hour < policy.winnersHour) notes.push(`Top 5 del día: a partir de las ${String(policy.winnersHour).padStart(2, "0")}:00.`);
    else actions.push({ kind: "WINNERS", date: local.date, reason: "Primer ciclo del día: el Analista Top 5 y el Arquitecto de marcas." });
  }

  // 3 · Jarvis + the six agents: products with a fresh evaluation and no proposal yet (a re-evaluated one waits a cycle)
  let budget = f.spendBlocked?.llm ? 0 : Math.max(0, Math.min(policy.maxReviewsPerCycle, policy.maxReviewsPerDay - f.reviewsLast24h));
  // the Director's order goes first: the whole team on the product the investment is planned for
  const dr = order?.review && !reevaluating.has(order.review.productId) ? order.review : null;
  const drScheduled = Boolean(dr && budget > 0);
  if (dr && budget > 0) {
    actions.push({ kind: "REVIEW", productId: dr.productId, evaluationId: dr.evaluationId, name: dr.name, reason: dr.reason, director: true });
    budget -= 1;
  } else if (dr) notes.push(f.spendBlocked?.llm ? "Tope diario de la IA alcanzado: la revisión que encargó el Director espera a mañana." : "Tope de revisiones alcanzado: la revisión que encargó el Director espera.");
  const toReview = active
    .filter((p) => !(drScheduled && p.evaluationId === dr!.evaluationId))
    .filter((p) => p.evaluationId && p.verdict && policy.reviewVerdicts.includes(p.verdict) && !p.proposed && !p.decided && !reevaluating.has(p.productId))
    .sort((a, b) => (b.totalScore ?? 0) - (a.totalScore ?? 0) || a.productId.localeCompare(b.productId));
  for (const p of toReview.slice(0, budget)) {
    actions.push({ kind: "REVIEW", productId: p.productId, evaluationId: p.evaluationId!, name: p.name, reason: `${p.verdict} ${(p.totalScore ?? 0).toFixed(1)}/100 sin propuesta de Jarvis.` });
  }
  if (toReview.length > budget) {
    notes.push(f.spendBlocked?.llm ? `Tope diario de la IA alcanzado: ${toReview.length} producto(s) esperan revisión hasta mañana (Configuración → Gasto).`
      : budget === 0 && f.reviewsLast24h >= policy.maxReviewsPerDay
      ? `Tope diario de revisiones con los agentes alcanzado (${policy.maxReviewsPerDay} en 24 h): ${toReview.length} producto(s) esperan.`
      : `${toReview.length - budget} producto(s) más esperan revisión (máximo ${policy.maxReviewsPerCycle} por ciclo).`);
  }

  const dailyReport = local.hour >= policy.reportHour && f.lastReportDate !== local.date;
  return { ...base, skipped: null, actions, notes, dailyReport };
}

// ─────────────────────────────── CEO inbox ───────────────────────────────

export type InboxKind = "APPROVE_PRODUCT" | "VALIDATE_OPPORTUNITY" | "ORDER_INVENTORY" | "POLICY_CHANGE" | "CONFIRM_RESULT" | "PROVIDE_DATA" | "REORDER";

export interface InboxItem {
  key: string;
  kind: InboxKind;
  title: string;
  detail: string;
  /** Why only the CEO can do it. */
  why: string;
  href: string;
  /** Higher first. */
  priority: number;
  since: string | null;
}

export interface InboxFacts {
  /** Jarvis proposals on the latest evaluation of a product the CEO has not decided yet. */
  proposals: Array<{ productId: string; name: string; evaluationId: string; type: "APPROVE" | "REJECT" | "HOLD"; rationale: string; score: number; at: string | null }>;
  /** Swarm opportunities Jarvis proposes to VALIDATE that the CEO has not decided. */
  opportunities: Array<{ missionId: string; key: string; name: string; score: number; at: string | null }>;
  /** Products the CEO approved that have no launch yet (inventory and listing are the next money steps). */
  approved: Array<{ productId: string; name: string; stage: string; at: string | null }>;
  calibrationPending: { id: string; version: string | null; at: string } | null;
  awaitingTacos: Array<{ trackingId: string; product: string; marketplace: string; at: string }>;
  /**
   * Niches opened from a swarm opportunity (`Radar · …`) still without the Helium 10 Xray export: the 12-point
   * validation cannot run without it, and only a person with the Helium 10 account can download it.
   */
  nichesAwaitingData?: Array<{ projectId: string; name: string; at: string }>;
  /** Mejora 6 · launches whose latest sales reading says the stock reaches the reorder point (or runs out before a new lot). */
  reorders?: Array<{ trackingId: string; productId: string; product: string; marketplace: string; status: "REORDER_NOW" | "STOCKOUT_RISK"; units: number | null; cashTotal: number | null; depositAtOrder: number | null; currency: string; detail: string; at: string }>;
}

const KIND_RANK: Record<InboxKind, number> = { APPROVE_PRODUCT: 90, REORDER: 85, ORDER_INVENTORY: 80, POLICY_CHANGE: 70, VALIDATE_OPPORTUNITY: 60, PROVIDE_DATA: 55, CONFIRM_RESULT: 50 };
const PROPOSAL_LABEL = { APPROVE: "aprobar", REJECT: "descartar", HOLD: "pedir más datos" } as const;

/** Everything waiting for the CEO because it costs money or cannot be undone. Pure; ordered by priority then key. */
export function ceoInbox(f: InboxFacts): InboxItem[] {
  const out: InboxItem[] = [];
  for (const p of f.proposals) {
    out.push({
      key: `product:${p.evaluationId}`, kind: "APPROVE_PRODUCT", since: p.at,
      title: `${p.name}: Jarvis propone ${PROPOSAL_LABEL[p.type]}`,
      detail: p.rationale,
      why: "Aprobar un producto lo pasa a compras: compromete dinero.",
      href: "/jarvis", priority: KIND_RANK.APPROVE_PRODUCT + (p.type === "APPROVE" ? 5 : 0) + Math.min(4, Math.floor(p.score / 25)),
    });
  }
  for (const a of f.approved) {
    out.push({
      key: `inventory:${a.productId}`, kind: "ORDER_INVENTORY", since: a.at,
      title: `${a.name}: pedir el primer lote y publicar el listing`,
      detail: "Aprobado por el CEO y sin lanzamiento: el siguiente paso es la orden de compra al proveedor y la publicación.",
      why: "Pedir inventario y publicar son pagos e irreversibles: el sistema nunca los hace.",
      href: `/productos/${a.productId}`, priority: KIND_RANK.ORDER_INVENTORY,
    });
  }
  if (f.calibrationPending) {
    out.push({
      key: `policy:${f.calibrationPending.id}`, kind: "POLICY_CHANGE", since: f.calibrationPending.at,
      title: "Decidir la calibración de la política del Gatekeeper",
      detail: `Propuesta ${f.calibrationPending.version ?? ""} aprendida de los lanzamientos reales.`.replace("  ", " "),
      why: "Cambiar la política cambia qué productos pasan: decide el CEO.",
      href: "/aprendizaje", priority: KIND_RANK.POLICY_CHANGE,
    });
  }
  for (const o of f.opportunities) {
    out.push({
      key: `opportunity:${o.missionId}:${o.key}`, kind: "VALIDATE_OPPORTUNITY", since: o.at,
      title: `${o.name}: el enjambre propone validarla`,
      detail: `Puntuación de cribado ${Math.round(o.score * 100)}/100. La validación de 12 puntos necesita datos que solo tú tienes (Xray, flete, aranceles).`,
      why: "Validarla abre un nicho y pide datos reales: no se inventan.",
      href: "/jarvis", priority: KIND_RANK.VALIDATE_OPPORTUNITY + Math.min(9, Math.floor((o.score * 100) / 11)),
    });
  }
  for (const t of f.awaitingTacos) {
    out.push({
      key: `tacos:${t.trackingId}`, kind: "CONFIRM_RESULT", since: t.at,
      title: `Confirmar el resultado de ${t.product} (${t.marketplace})`,
      detail: "Las ventas reales están leídas: falta tu TACoS para registrar el resultado y aprender de él.",
      why: "El resultado real alimenta la calibración: lo confirma el CEO.",
      href: "/aprendizaje", priority: KIND_RANK.CONFIRM_RESULT,
    });
  }
  for (const n of f.nichesAwaitingData ?? []) {
    out.push({
      key: `niche-data:${n.projectId}`, kind: "PROVIDE_DATA", since: n.at,
      title: `${n.name}: subir el export Xray de Helium 10`,
      detail: "El nicho está abierto para la validación de 12 puntos; sin el Xray del top 10 de Amazon el Gatekeeper no puede evaluar. Después, flete y aranceles en el formulario.",
      why: "Solo se descarga con tu cuenta de Helium 10 (no tiene API pública): no se inventa.",
      href: `/nichos/${n.projectId}`, priority: KIND_RANK.PROVIDE_DATA,
    });
  }
  for (const r of f.reorders ?? []) {
    const money = r.units !== null ? ` Pedido sugerido: ${r.units} uds${r.cashTotal !== null ? `, ~${Math.round(r.cashTotal)} ${r.currency} aterrizado` : ""}${r.depositAtOrder !== null ? ` (depósito al proveedor ${Math.round(r.depositAtOrder)} ${r.currency})` : ""}.` : "";
    out.push({
      key: `reorder:${r.trackingId}`, kind: "REORDER", since: r.at,
      title: `${r.product} (${r.marketplace}): ${r.status === "STOCKOUT_RISK" ? "pagar la reposición ya, riesgo de rotura de stock" : "pagar la reposición"}`,
      detail: `${r.detail}${money}`,
      why: "Pagar al proveedor es dinero: el sistema calcula cuánto y cuándo, el pago es tuyo.",
      href: "/aprendizaje", priority: KIND_RANK.REORDER + (r.status === "STOCKOUT_RISK" ? 4 : 0),
    });
  }
  return out.sort((a, b) => b.priority - a.priority || a.key.localeCompare(b.key));
}

// ─────────────────────────────── daily report ───────────────────────────────

export interface CycleSummary {
  status: string;
  startedAt: string;
  missions: number;
  reevaluations: number;
  reviews: number;
  failed: number;
}

export interface AutopilotReport {
  date: string;
  cycles: number;
  missions: number;
  reevaluations: number;
  reviews: number;
  failed: number;
  inbox: number;
  lines: string[];
}

/** The daily report: what the company did in the last 24 h on its own and what waits for the CEO. Pure. */
export function autopilotReport(date: string, cycles: CycleSummary[], inbox: InboxItem[]): AutopilotReport {
  const sum = (k: "missions" | "reevaluations" | "reviews" | "failed") => cycles.reduce((a, c) => a + c[k], 0);
  const r = { date, cycles: cycles.length, missions: sum("missions"), reevaluations: sum("reevaluations"), reviews: sum("reviews"), failed: sum("failed"), inbox: inbox.length };
  const lines = [
    `Últimas 24 h: ${r.cycles} ciclo(s) · ${r.missions} misión(es) del enjambre · ${r.reevaluations} re-evaluación(es) · ${r.reviews} revisión(es) de Jarvis con los agentes${r.failed ? ` · ${r.failed} paso(s) fallido(s)` : ""}.`,
    inbox.length ? `Te esperan ${inbox.length} decisión(es):` : "No hay decisiones esperándote.",
    ...inbox.slice(0, 5).map((i) => `• ${i.title}`),
    ...(inbox.length > 5 ? [`• … y ${inbox.length - 5} más en Configuración.`] : []),
  ];
  return { ...r, lines };
}

// ─────────────────────────────── automation catalogue ───────────────────────────────

export interface AutomationEntry {
  key: string;
  name: string;
  cadence: string;
  /** Cron pattern when it is one, with its time zone. */
  cron: string | null;
  timezone: string | null;
  where: "worker" | "Claude Code";
  does: string;
  spends: string;
  /** The autopilot switch stops it. */
  pausable: boolean;
  /** Where its runs are recorded (OpsRun kind, ImprovementRun, AutopilotCycle…). */
  record: "AUTOPILOT" | "IMPROVEMENT" | "OPS" | "WINNERS" | "NONE";
  opsKind?: string;
}

/** Every automatic task of the system, for Configuración. Pure; reads the policies only. */
export function automationCatalog(o: { autopilot?: AutopilotPolicy; improveEveryMinutes: number; sweepEveryMinutes: number; codeAgentCron: string }): AutomationEntry[] {
  const a = o.autopilot ?? AUTOPILOT_POLICY;
  const s = OPS_POLICY.schedule;
  const tz = s.timezone;
  return [
    { key: "autopilot", name: "Piloto automático", cadence: `cada ${a.cycleEveryMinutes} min`, cron: null, timezone: null, where: "worker", record: "AUTOPILOT", pausable: true,
      does: `Misión del enjambre (una cada ${a.missionEveryHours} h, temas en rotación), re-evaluación de lo que tiene más de ${a.reevaluateAfterDays} días y revisión de Jarvis con los 6 agentes (máx. ${a.maxReviewsPerDay}/día). Propone: nunca decide.`,
      spends: "LIVE: créditos de scrapers y uso de la IA (con topes)" },
    { key: "squads", name: "Equipos de investigación por mercado", cadence: `EE. UU. y Portugal cada ${SQUADS_POLICY.focusEveryHours} h · resto cada ${SQUADS_POLICY.otherEveryHours} h`, cron: null, timezone: null, where: "worker", record: "AUTOPILOT", pausable: true,
      does: `${SQUADS_POLICY.squads.length} equipos (uno por país, con 4 scouts cada uno) salen por turnos con una misión del enjambre solo en su mercado; uno por ciclo del piloto.`, spends: "LIVE: créditos de scrapers (dentro del tope diario)" },
    { key: "maintenance", name: "Agentes de mantenimiento", cadence: `cada ${MAINTENANCE_POLICY.tickEveryMinutes} min (claves cada ${MAINTENANCE_POLICY.vaultEverySeconds} s)`, cron: null, timezone: null, where: "worker", record: "NONE", pausable: false,
      does: `Aplican las claves del panel, comprueban cada fuente al cambiar sus claves y cada ${MAINTENANCE_POLICY.probeEveryHours} h, reintentan las que fallan y comparan el formato de los datos cada ${MAINTENANCE_POLICY.readinessEveryHours} h. Nunca cambian una clave.`, spends: "nada (comprobaciones de solo lectura)" },
    { key: "winners", name: "Top 5 diario, marcas y plan del Director (Plataforma y Resultados)", cadence: `cada día desde las ${String(a.winnersHour).padStart(2, "0")}:00`, cron: null, timezone: tz, where: "worker", record: "WINNERS", pausable: true,
      does: "Estresa todo el pipeline, elige como mucho 5 productos que superan todos los filtros con colchón y agrupa los ganadores en marcas por sector y sub-nicho; después el Director de Proyecto recalcula el plan de la primera inversión.", spends: "nada" },
    { key: "briefing", name: "Briefing diario", cadence: "cada día 06:40", cron: s.briefingCron, timezone: tz, where: "worker", record: "OPS", opsKind: "DAILY_BRIEFING", pausable: false,
      does: "Oportunidades, alertas y siguientes pasos por responsable (webhook en LIVE).", spends: "nada" },
    { key: "sync", name: "Sincronización de marketplaces", cadence: "cada 6 h", cron: s.syncCron, timezone: tz, where: "worker", record: "OPS", opsKind: "MARKETPLACE_SYNC", pausable: false,
      does: "Observaciones y tarifas reales → re-evaluación sin mover etapas → alertas.", spends: "nada (APIs de solo lectura)" },
    { key: "study", name: "Estudio de mercado en los 6 Amazon", cadence: "lunes 07:23", cron: s.studyCron, timezone: tz, where: "worker", record: "OPS", opsKind: "MARKET_STUDY", pausable: false,
      does: "Imágenes, Buy Box y economía por marketplace de cada producto.", spends: "nada (APIs de solo lectura)" },
    { key: "portfolio-watch", name: "Vigilancia de la cartera bajo estrés", cadence: "lunes 07:41", cron: s.portfolioWatchCron, timezone: tz, where: "worker", record: "OPS", opsKind: "PORTFOLIO_WATCH", pausable: false,
      does: "Todo el pipeline por los 7 escenarios de estrés frente a la ronda anterior → alertas.", spends: "nada" },
    { key: "launch-sales", name: "Ventas y publicidad reales", cadence: "cada 2 h (:53)", cron: s.launchSalesCron, timezone: tz, where: "worker", record: "OPS", opsKind: "LAUNCH_SALES", pausable: false,
      does: "Lee ventas, tarifas y Amazon Ads de los lanzamientos; recalibra si cambian los resultados.", spends: "nada (APIs de solo lectura)" },
    { key: "improvement", name: "Auditor de mejora continua", cadence: `cada ${o.improveEveryMinutes} min`, cron: null, timezone: null, where: "worker", record: "IMPROVEMENT", pausable: false,
      does: "Lee las tablas propias y prioriza lo que falla o se desvía. Propone, nunca aplica.", spends: "nada" },
    { key: "sweep", name: "Barrido de ejecuciones colgadas", cadence: `cada ${o.sweepEveryMinutes} min`, cron: null, timezone: null, where: "worker", record: "NONE", pausable: false,
      does: "Marca como fallidas las ejecuciones de agentes sin worker o con el proceso perdido.", spends: "nada" },
    { key: "code-agent", name: "Agente de código", cadence: "cada 6 h", cron: o.codeAgentCron, timezone: "UTC", where: "Claude Code", record: "NONE", pausable: false,
      does: "Una mejora por pasada en su propia rama con su test (docs/mejora-continua.md). Nunca fusiona.", spends: "uso de Claude (4 pasadas al día)" },
  ];
}
