/**
 * Mission control (2026-12-21): every agent of the organisation, every channel of telemetry and every number that matters,
 * on one screen that refreshes every two seconds.
 *
 * Pure: the database runtime hands the rows (timestamps, statuses, the last readings) and the instant; this bins them per
 * minute and per hour, compares each window with the one before (what goes up and what goes down), works out the state of
 * every agent from what it actually did, and builds the go/no-go poll of the heads. Nothing is estimated and nothing is
 * random: a moving number is a count, a sum or a stored reading that changed.
 */
import type { HeadVote } from "./heads.js";
import { moneyBoard, type MoneyBoard, type MoneyFacts } from "./money.js";

export const MISSION_POLICY = {
  version: "evolvix-mission-2026.12",
  /** Push interval of the stream. */
  pushMs: 2000,
  /** Telemetry channels: the last hour minute by minute, compared with the hour before. */
  telemetry: { bins: 60, binMinutes: 1 },
  /** Agent roster: 24 hourly bins; ACTIVE if it did something in the last hour, ON WATCH in the last 24 h. */
  roster: { bins: 24, binMinutes: 60, activeMinutes: 60 },
  log: { size: 40 },
  /** Overall status: failures in the last hour that turn it to ATENCIÓN (≥ 1) or ALERTA (≥ alert). */
  failures: { alert: 3 },
  /**
   * What each node of the organisation does that leaves a row. Every node also owns its own agent runs (`RUN:<key>`) and
   * swarm tasks (`TASK:<key>`). The desk of the Director (import, legal, tax, sectors, logistics, quality, marketing, design)
   * computes inside each plan of the Director, so a new plan is work of all of them.
   */
  sources: {
    JARVIS: ["RUN:JARVIS"],
    HEAD_MARKET_INTEL: ["HEADS"],
    HEAD_PRODUCT_SUPPLY: ["RUN:SOURCING", "RUN:CFO", "RUN:COMPLIANCE", "HEADS"],
    HEAD_GROWTH: ["RUN:LISTING", "RUN:MEDIA_BUYER", "HEADS"],
    HEAD_PLATFORM: ["WINNERS", "IMPROVE", "HEADS"],
    PROJECT_DIRECTOR: ["DIRECTOR", "HEADS"],
    HEAD_IMPORT: ["DIRECTOR", "OUTREACH"],
    HEAD_LEGAL: ["DIRECTOR", "HEADS"],
    HEAD_TAX: ["DIRECTOR"],
    HEAD_SECTORS: ["DIRECTOR"],
    HEAD_LOGISTICS: ["DIRECTOR", "HEADS"],
    HEAD_QUALITY: ["DIRECTOR"],
    HEAD_MARKETING: ["DIRECTOR"],
    HEAD_DESIGN: ["DIRECTOR"],
    SELLER_ANALYST: ["SELLERS"],
    WINNERS_ANALYST: ["WINNERS"],
    BRAND_ARCHITECT: ["WINNERS"],
    PLATFORM_AUDITOR: ["IMPROVE"],
    COMPETITION_WATCH: ["OPS:MARKETPLACE_SYNC", "OPS:PORTFOLIO_WATCH", "OPS:COMPETITOR_WATCH"],
    TARIFF_AGENT: ["DIRECTOR"],
    CUSTOMS_AGENT: ["DIRECTOR"],
    PURCHASING_AGENT: ["DIRECTOR"],
    SUPPLIER_OUTREACH: ["OUTREACH"],
    TRADEMARK_AGENT: ["DIRECTOR"],
    TAX_AGENT: ["DIRECTOR"],
    FREIGHT_AGENT: ["DIRECTOR"],
    QUALITY_AGENT: ["DIRECTOR"],
    BRAND_STRATEGIST: ["DIRECTOR"],
    COPYWRITER: ["DIRECTOR"],
    CREATOR_MANAGER: ["DIRECTOR"],
    BRAND_DESIGNER: ["DIRECTOR"],
    LISTING_DESIGNER: ["DIRECTOR"],
    PACKAGING_DESIGNER: ["DIRECTOR"],
    HEAD_MARKETS: ["SQUAD:US", "SQUAD:PT", "SQUAD:UK", "SQUAD:ES", "SQUAD:DE", "SQUAD:FR", "SQUAD:IT"],
    SQUAD_US: ["SQUAD:US"], SQUAD_PT: ["SQUAD:PT"], SQUAD_UK: ["SQUAD:UK"], SQUAD_ES: ["SQUAD:ES"], SQUAD_DE: ["SQUAD:DE"], SQUAD_FR: ["SQUAD:FR"], SQUAD_IT: ["SQUAD:IT"],
    HEAD_MAINTENANCE: ["MAINT", "MAINT:PROBE", "MAINT:READINESS"],
    MAINT_KEYS: ["MAINT"],
    MAINT_CONNECTIONS: ["MAINT:PROBE"],
    MAINT_READINESS: ["MAINT:READINESS"],
    MAINT_HEARTBEAT: ["MAINT"],
  } as Record<string, string[]>,
  /** The machinery that is not a person in the organisation chart but works all day. */
  systems: [
    { key: "BRAIN", name: "El Cerebro", title: "Mide 8 resultados clave, encuentra el cuello de botella y manda", sources: ["BRAIN"], href: "/cerebro" },
    { key: "AUTOPILOT", name: "Piloto automático", title: "Un ciclo cada 30 min: misiones, re-evaluaciones, revisiones y decisiones", sources: ["AUTOPILOT"], href: "/configuracion" },
    { key: "GATEKEEPER", name: "Gatekeeper de 12 puntos", title: "Cada evaluación con su veredicto y su puntuación", sources: ["EVAL"], href: "/nichos" },
    { key: "HEADS_TABLE", name: "Mesa de responsables", title: "Sí, no o duda de los 7 jefes por producto, cada hora", sources: ["HEADS"], href: "/responsables" },
    { key: "OPERATIONS", name: "Operaciones", title: "Briefing, estudio de mercado y lectura de ventas", sources: ["OPS:DAILY_BRIEFING", "OPS:MARKET_STUDY", "OPS:LAUNCH_SALES"], href: "/operaciones" },
    { key: "CATALOG", name: "Escáner de catálogo", title: "Barridos de los marketplaces, producto a producto", sources: ["CATALOG"], href: "/escaner" },
  ],
  departments: {
    EXECUTIVE: "Mando",
    MARKET_INTELLIGENCE: "Inteligencia de mercado",
    PRODUCT_SUPPLY: "Producto y proveedores",
    GROWTH: "Crecimiento",
    PLATFORM: "Plataforma y resultados",
    IMPORT: "Importación y aduanas",
    LEGAL: "Marca y legal",
    TAX: "Impuestos",
    SECTORS: "Sectores",
    LOGISTICS: "Logística",
    QUALITY: "Calidad",
    MARKETING: "Marketing",
    DESIGN: "Diseño",
    MARKETS: "Equipos por mercado",
    MAINTENANCE: "Mantenimiento",
    SYSTEMS: "Sistemas 24/7",
  } as Record<string, string>,
} as const;

export type MissionPolicy = typeof MISSION_POLICY;

export interface MissionActivity {
  source: string;
  at: string;
  /** true = finished well, false = failed, null = not a finished job (a plan, a reading, a message). */
  ok: boolean | null;
  running?: boolean;
  text: string;
  href?: string | null;
}

export interface MissionReading {
  key: string;
  label: string;
  unit: "EUR" | "PCT" | "PTS" | "N";
  value: number | null;
  previous: number | null;
  at: string | null;
  /** Which direction is good news. */
  better: "UP" | "DOWN" | "NONE";
  href?: string | null;
}

export interface MissionFacts {
  now: string;
  mode: "LIVE" | "SANDBOX";
  org: Array<{ key: string; name: string; level: number; department: string; title: string }>;
  /** What happened in the last 24 h (and what is running now). */
  activity: MissionActivity[];
  /** Raw timestamps of the last 2 h per channel (weights = tokens, items…). */
  channels: Array<{ key: string; label: string; unit: string; better: "UP" | "DOWN" | "NONE"; times: string[]; weights?: number[] }>;
  readings: MissionReading[];
  poll: {
    product: string | null; productId: string | null; at: string | null; table: HeadVote | null; tableReason: string | null;
    heads: Array<{ key: string; area: string; vote: HeadVote; reason: string }>;
  } | null;
  clocks: {
    workerStatus: string | null; workerStartedAt: string | null; workerBeatAt: string | null;
    lastCycleAt: string | null; cycleEveryMinutes: number; autopilotPaused: boolean;
    lastHeadsAt: string | null; headsEveryMinutes: number;
    lastAuditAt: string | null; auditEveryMinutes: number;
  };
  alerts: { open: number; critical: number };
  /** Measured in the process that serves the screen. */
  system: { dbMs: number; heapMb: number; rssMb: number; uptimeS: number; load1: number; cpus: number } | null;
  /** Real sales readings and the Director's plan (optional: boards before 2026-12-21 had none). */
  money?: MoneyFacts;
}

export type Trend = "SUBE" | "BAJA" | "ESTABLE";
export type Tone = "good" | "bad" | "neutral";
export type NodeState = "EN_CURSO" | "ACTIVO" | "GUARDIA" | "FALLO" | "ESPERA";

export interface MissionChannel {
  key: string; label: string; unit: string; start: string; binMinutes: number; values: number[];
  lastHour: number; prevHour: number; delta: number; trend: Trend; tone: Tone;
}
export interface MissionReadingOut extends MissionReading { delta: number | null; trend: Trend | null; tone: Tone }
export interface MissionNode {
  key: string; name: string; title: string; level: number; state: NodeState;
  last1h: number; last24h: number; ok24h: number; fail24h: number; bins: number[];
  lastText: string | null; lastAt: string | null; href: string | null;
}
export interface MissionDepartment { key: string; label: string; nodes: MissionNode[]; busy: number }

export interface MissionBoard {
  policyVersion: string;
  now: string;
  mode: "LIVE" | "SANDBOX";
  status: { level: "NOMINAL" | "ATENCION" | "ALERTA"; reasons: string[] };
  channels: MissionChannel[];
  readings: MissionReadingOut[];
  departments: MissionDepartment[];
  states: Record<NodeState, number>;
  poll: (MissionFacts["poll"] & { go: number; noGo: number; hold: number }) | null;
  countdowns: Array<{ key: string; label: string; lastAt: string | null; dueAt: string | null; everyMinutes: number; paused?: boolean }>;
  met: { since: string | null; beatAt: string | null; workerStatus: string | null };
  alerts: { open: number; critical: number };
  log: Array<MissionActivity & { who: string }>;
  system: MissionFacts["system"];
  money: MoneyBoard | null;
}

const ms = (iso: string) => new Date(iso).getTime();
const trendOf = (d: number): Trend => (d > 0 ? "SUBE" : d < 0 ? "BAJA" : "ESTABLE");
const toneOf = (d: number, better: "UP" | "DOWN" | "NONE"): Tone =>
  d === 0 || better === "NONE" ? "neutral" : (d > 0) === (better === "UP") ? "good" : "bad";

/** Bins `times` into `bins` windows of `binMinutes` ending at `end` (exclusive start, inclusive end). */
function bin(times: string[], end: number, bins: number, binMinutes: number, weights?: number[]): number[] {
  const width = binMinutes * 60_000;
  const start = end - bins * width;
  const out = new Array<number>(bins).fill(0);
  times.forEach((t, i) => {
    const at = ms(t);
    if (!(at > start && at <= end)) return;
    out[Math.min(bins - 1, Math.floor((at - start - 1) / width))]! += weights?.[i] ?? 1;
  });
  return out;
}
const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);

export function missionBoard(f: MissionFacts, policy: MissionPolicy = MISSION_POLICY): MissionBoard {
  const now = ms(f.now);
  const t = policy.telemetry;
  const hourMs = t.bins * t.binMinutes * 60_000;

  const channels: MissionChannel[] = f.channels.map((c) => {
    const values = bin(c.times, now, t.bins, t.binMinutes, c.weights);
    const prev = bin(c.times, now - hourMs, 1, t.bins * t.binMinutes, c.weights);
    const lastHour = sum(values);
    const prevHour = prev[0]!;
    const delta = lastHour - prevHour;
    return {
      key: c.key, label: c.label, unit: c.unit, start: new Date(now - hourMs).toISOString(), binMinutes: t.binMinutes, values,
      lastHour, prevHour, delta, trend: trendOf(delta), tone: toneOf(delta, c.better),
    };
  });

  const readings: MissionReadingOut[] = f.readings.map((r) => {
    const delta = r.value !== null && r.previous !== null ? r.value - r.previous : null;
    return { ...r, delta, trend: delta === null ? null : trendOf(delta), tone: delta === null ? "neutral" : toneOf(delta, r.better) };
  });

  // activity by source, newest first
  const bySource = new Map<string, MissionActivity[]>();
  for (const a of [...f.activity].sort((x, y) => y.at.localeCompare(x.at) || x.text.localeCompare(y.text))) {
    if (ms(a.at) > now && !a.running) continue;
    const list = bySource.get(a.source) ?? [];
    list.push(a);
    bySource.set(a.source, list);
  }
  const r = policy.roster;
  const day = now - r.bins * r.binMinutes * 60_000;
  const active = now - r.activeMinutes * 60_000;

  function node(key: string, name: string, title: string, level: number, sources: string[], href: string | null): MissionNode {
    const items = sources.flatMap((s) => bySource.get(s) ?? []).sort((x, y) => y.at.localeCompare(x.at) || x.text.localeCompare(y.text));
    const inDay = items.filter((a) => ms(a.at) > day && ms(a.at) <= now);
    const done = inDay.filter((a) => !a.running);
    const last = done[0] ?? null;
    const running = items.some((a) => a.running);
    const state: NodeState = running ? "EN_CURSO"
      : !last ? "ESPERA"
      : last.ok === false ? "FALLO"
      : ms(last.at) > active ? "ACTIVO" : "GUARDIA";
    return {
      key, name, title, level, state,
      last1h: done.filter((a) => ms(a.at) > active).length,
      last24h: done.length,
      ok24h: done.filter((a) => a.ok === true).length,
      fail24h: done.filter((a) => a.ok === false).length,
      bins: bin(done.map((a) => a.at), now, r.bins, r.binMinutes),
      lastText: (running ? items.find((a) => a.running)?.text : last?.text) ?? null,
      lastAt: last?.at ?? null,
      href: (running ? items.find((a) => a.running)?.href : last?.href) ?? href,
    };
  }

  const depOrder = Object.keys(policy.departments);
  const groups = new Map<string, MissionNode[]>();
  for (const n of f.org) {
    const sources = [`RUN:${n.key}`, `TASK:${n.key}`, ...(policy.sources[n.key] ?? [])];
    const list = groups.get(n.department) ?? [];
    list.push(node(n.key, n.name, n.title, n.level, [...new Set(sources)], null));
    groups.set(n.department, list);
  }
  groups.set("SYSTEMS", policy.systems.map((s) => node(s.key, s.name, s.title, 0, [...s.sources], s.href)));
  const departments: MissionDepartment[] = [...groups.entries()]
    .sort((a, b) => (depOrder.indexOf(a[0]) + 1 || 99) - (depOrder.indexOf(b[0]) + 1 || 99))
    .map(([key, nodes]) => ({
      key, label: policy.departments[key] ?? key,
      nodes: [...nodes].sort((a, b) => b.level - a.level),
      busy: nodes.filter((n) => n.state === "EN_CURSO" || n.state === "ACTIVO").length,
    }));
  const states: Record<NodeState, number> = { EN_CURSO: 0, ACTIVO: 0, GUARDIA: 0, FALLO: 0, ESPERA: 0 };
  for (const d of departments) for (const n of d.nodes) states[n.state] += 1;

  // overall status: what a flight director would call out
  const reasons: string[] = [];
  let level: MissionBoard["status"]["level"] = "NOMINAL";
  const raise = (l: "ATENCION" | "ALERTA", why: string) => {
    reasons.push(why);
    if (l === "ALERTA" || level === "NOMINAL") level = l;
  };
  const failures = channels.find((c) => c.key === "failures")?.lastHour ?? 0;
  if (f.clocks.workerStatus === "DOWN") raise("ALERTA", "El worker no late: los trabajos programados están parados.");
  else if (f.clocks.workerStatus === "LATE") raise("ATENCION", "El worker va con retraso en su latido.");
  if (failures >= policy.failures.alert) raise("ALERTA", `${failures} fallos en la última hora.`);
  else if (failures > 0) raise("ATENCION", `${failures} fallo(s) en la última hora.`);
  if (f.alerts.critical > 0) raise("ATENCION", `${f.alerts.critical} alerta(s) crítica(s) abiertas.`);
  if (f.clocks.autopilotPaused) raise("ATENCION", "El piloto automático está en pausa.");

  const due = (last: string | null, every: number) => (last ? new Date(ms(last) + every * 60_000).toISOString() : null);
  const countdowns: MissionBoard["countdowns"] = [
    { key: "autopilot", label: "Próximo ciclo del piloto", lastAt: f.clocks.lastCycleAt, dueAt: due(f.clocks.lastCycleAt, f.clocks.cycleEveryMinutes), everyMinutes: f.clocks.cycleEveryMinutes, paused: f.clocks.autopilotPaused },
    { key: "heads", label: "Próxima votación de la mesa", lastAt: f.clocks.lastHeadsAt, dueAt: due(f.clocks.lastHeadsAt, f.clocks.headsEveryMinutes), everyMinutes: f.clocks.headsEveryMinutes },
    ...(f.money ? [{ key: "sales", label: "Próxima lectura de ventas", lastAt: f.money.lastReadAt, dueAt: due(f.money.lastReadAt, f.money.everyMinutes), everyMinutes: f.money.everyMinutes }] : []),
    { key: "audit", label: "Próxima auditoría interna", lastAt: f.clocks.lastAuditAt, dueAt: due(f.clocks.lastAuditAt, f.clocks.auditEveryMinutes), everyMinutes: f.clocks.auditEveryMinutes },
  ];

  const names = new Map<string, string>();
  for (const d of departments) for (const n of d.nodes) for (const s of [`RUN:${n.key}`, `TASK:${n.key}`]) names.set(s, n.name);
  for (const s of policy.systems) for (const src of s.sources) if (!names.has(src)) names.set(src, s.name);
  const extra: Record<string, string> = { DIRECTOR: "Director de Proyecto", WINNERS: "Analista Top 5", SELLERS: "Analista de vendedores", OUTREACH: "Contacto con proveedores", IMPROVE: "Auditor de plataforma", "OPS:MARKETPLACE_SYNC": "Vigía de competencia", "OPS:PORTFOLIO_WATCH": "Vigía de competencia", "OPS:COMPETITOR_WATCH": "Vigía de competencia" };
  const log = [...f.activity]
    .filter((a) => ms(a.at) <= now || a.running)
    .sort((x, y) => y.at.localeCompare(x.at) || x.text.localeCompare(y.text))
    .slice(0, policy.log.size)
    .map((a) => ({ ...a, who: extra[a.source] ?? names.get(a.source) ?? a.source }));

  const poll = f.poll ? {
    ...f.poll,
    go: f.poll.heads.filter((h) => h.vote === "SI").length,
    noGo: f.poll.heads.filter((h) => h.vote === "NO").length,
    hold: f.poll.heads.filter((h) => h.vote === "DUDA").length,
  } : null;

  return {
    policyVersion: policy.version, now: f.now, mode: f.mode,
    status: { level, reasons },
    channels, readings, departments, states, poll, countdowns,
    money: f.money ? moneyBoard(f.money) : null,
    met: { since: f.clocks.workerStartedAt, beatAt: f.clocks.workerBeatAt, workerStatus: f.clocks.workerStatus },
    alerts: f.alerts, log, system: f.system,
  };
}
