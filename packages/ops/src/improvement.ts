/**
 * F14 · Mejora continua. A pure auditor over facts the runtime gathers from the database (no I/O here):
 * it looks for what keeps going wrong or keeps costing accuracy, and turns it into a prioritised backlog.
 *
 * - It proposes, never applies: code changes, data fixes, policy versions and decisions stay with the CEO.
 * - Same facts → same findings (deterministic order: priority, then key).
 * - `reconcileImprovements` keeps one finding per key: new ones open, repeated ones refresh (a dismissal sticks while
 *   the condition lasts), and those whose condition disappeared resolve themselves.
 */

export const IMPROVEMENT_POLICY = {
  version: "evolvix-improve-2026.12",
  /** How often the worker audits (minutes). */
  everyMinutes: 15,
  /** Activity window the audit reads (days). */
  windowDays: 14,
  /** Below this many runs a failure rate is noise. */
  minRuns: 3,
  failureRate: { warn: 0.2, high: 0.5 },
  /** A data-contract breach of a scout: the score of that source is wrong until the mapping is fixed. */
  contractHigh: 1,
  /** An alert that keeps coming back points at a cause nobody fixed. */
  recurringOccurrences: 3,
  /** Days an open CRITICAL alert, a pending calibration or a reading awaiting the TACoS may wait. */
  staleDecisionDays: 7,
  /** Days after which the evaluation of an active product is old (markets move). */
  staleEvaluationDays: 30,
  /** Share of the latest evaluations missing a metric's data before it is a pattern. */
  missingDataShare: 0.3,
  minEvaluations: 3,
  /** Forecast vs reality (bias = actual − predicted; relative for price and landed cost). */
  forecast: { minMature: 5, netMargin: -0.03, roi: -0.15, price: -0.05, acos: 0.05, returnRate: 0.02, landed: 0.05 },
  severityBase: { HIGH: 70, MEDIUM: 45, LOW: 20 },
  /** Active pipeline stages (an evaluation there should be current). */
  activeStages: ["SCREENING", "REVIEW", "APPROVED", "SOURCING", "COMPLIANCE", "LISTING", "LAUNCHED"],
} as const;

export type ImprovementSeverity = "HIGH" | "MEDIUM" | "LOW";
/** Who acts: CODE = the code agent / CTO (a branch to review) · DATA = fix an input · POLICY = a versioned policy change · DECISION = the CEO. */
export type ImprovementKind = "CODE" | "DATA" | "POLICY" | "DECISION";
export type ImprovementArea = "AGENTS" | "SWARM" | "CONNECTIONS" | "FORECAST" | "ALERTS" | "JOBS" | "PIPELINE" | "SALES";

export interface ImprovementFinding {
  key: string;
  rule: string;
  area: ImprovementArea;
  kind: ImprovementKind;
  severity: ImprovementSeverity;
  /** 0-100: severity base + magnitude. */
  priority: number;
  title: string;
  detail: string;
  recommendation: string;
  owner: string;
  href: string;
  evidence: Record<string, number | string | null>;
}

export interface ImprovementFacts {
  mode: "LIVE" | "SANDBOX";
  /** ISO instant of the audit. */
  now: string;
  agents: Array<{ agent: string; total: number; failed: number; topError?: string | null }>;
  swarm: Array<{ agentKey: string; total: number; failed: number; contractFailures: number; topError?: string | null }>;
  /** Latest readiness check per source. */
  readiness: Array<{ key: string; status: string; summary: string; checkedAt: string }>;
  /** Forecast errors of the latest calibration (null = no calibration yet). */
  forecast: null | { calibrationId: string; mature: number; bias: Partial<Record<ForecastField, number | null>> };
  calibrationPending: null | { id: string; createdAt: string };
  alerts: {
    /**
     * Active alerts seen more than once. Event alerts: `occurrences` counts new events. State alerts: `occurrences` only counts
     * the syncs that saw the same condition still there, so what recurs is `episodes` (times the key was opened: resolved and back).
     */
    recurring: Array<{ key: string; kind: string; title: string; occurrences: number; stateful?: boolean; episodes?: number }>;
    openCritical: Array<{ key: string; kind: string; title: string; firstSeenAt: string }>;
  };
  jobs: Array<{ kind: string; total: number; failed: number; lastError?: string | null }>;
  evaluations: {
    /** Latest evaluation of each product. */
    latest: number;
    /** metricId → how many of those latest evaluations lack its data. */
    missingByMetric: Record<string, number>;
    /** Active products whose latest evaluation is older than the policy allows (or that have none). */
    stale: Array<{ productId: string; name: string; stage: string; evaluatedAt: string | null }>;
  };
  sales: {
    /** Latest reading of each active launch tracking that is not READY. */
    notReady: Array<{ trackingId: string; product: string; marketplace: string; status: string; reason: string | null }>;
    awaitingTacos: Array<{ trackingId: string; product: string; marketplace: string; readAt: string }>;
  };
}

export type ForecastField = "netMargin" | "roi" | "price" | "acos" | "returnRate" | "landed";

const pct = (x: number) => `${(x * 100).toFixed(1).replace(".", ",")} %`;
const pp = (x: number) => `${(x * 100).toFixed(1).replace(".", ",")} pp`;
const days = (fromIso: string, toIso: string) => (Date.parse(toIso) - Date.parse(fromIso)) / 86_400_000;
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** What each metric needs when its data is missing (where it comes from). */
const METRIC_DATA: Record<string, { label: string; fix: string }> = {
  M01_DEMAND: { label: "Demanda", fix: "Sube el Xray del nicho y rellena BSR 90/365 d en el formulario." },
  M02_COMPETITION: { label: "Saturación", fix: "Sube el Xray (top 10) y la lista de marcas establecidas del nicho." },
  M03_UNIT_ECONOMICS: { label: "Unit economics", fix: "Completa coste, flete, aranceles y fulfilment de cada mercado (o sincroniza las tarifas reales)." },
  M04_SEASONALITY: { label: "Estacionalidad", fix: "Rellena las ventas de los últimos 12 meses (Helium 10 no las exporta)." },
  M05_VIRALITY: { label: "Potencial viral", fix: "Pide al Agente Hunter la demostrabilidad o lanza una misión del enjambre (engagement TikTok)." },
  M06_LOGISTICS: { label: "Logística", fix: "Medidas y peso del paquete del proveedor." },
  M07_LEGAL_COMPLIANCE: { label: "Legal y compliance", fix: "Pide al Agente Compliance el riesgo de patente y las certificaciones." },
  M08_DIFFERENTIATION: { label: "Diferenciación", fix: "Pega reseñas 1-3★ de la competencia en el lanzador de agentes." },
  M09_ACQUISITION_COST: { label: "Coste de adquisición", fix: "Sube Cerebro y Magnet (CPC, volumen) y la conversión PPC." },
  M10_PRICE_ELASTICITY: { label: "Elasticidad de precio", fix: "Sube el Xray (precios de la página 1)." },
  M11_CROSS_MARKET: { label: "Escalabilidad", fix: "Añade otros mercados en «Otros mercados» del formulario." },
  M12_LEAD_TIME: { label: "Lead time", fix: "Días de fabricación y tránsito de la cotización." },
};

const FORECAST: Record<ForecastField, { label: string; worse: "low" | "high"; relative: boolean; fix: string }> = {
  netMargin: { label: "margen neto", worse: "low", relative: false, fix: "Revisa qué coste se subestima (tarifas, devoluciones, almacenaje) y, si persiste, acepta la calibración que endurece el knockout de margen." },
  roi: { label: "ROI", worse: "low", relative: false, fix: "El coste aterrizado o el precio se previeron optimistas: revisa cotizaciones y precios de salida." },
  price: { label: "precio de venta", worse: "low", relative: true, fix: "Evalúa los candidatos al precio que sostiene la competencia (Buy Box), no al de salida." },
  acos: { label: "ACOS", worse: "high", relative: false, fix: "La conversión PPC o el CPC de Helium 10 son optimistas: usa una conversión más prudente en el formulario." },
  returnRate: { label: "tasa de devolución", worse: "high", relative: false, fix: "Sube la tasa de devolución prevista en las categorías afectadas." },
  landed: { label: "coste aterrizado", worse: "high", relative: true, fix: "Revisa flete, aranceles y gastos en origen de las cotizaciones." },
};

function finding(f: Omit<ImprovementFinding, "priority"> & { magnitude: number }): ImprovementFinding {
  const { magnitude, ...rest } = f;
  const priority = Math.round(IMPROVEMENT_POLICY.severityBase[f.severity] + clamp(magnitude, 0, 1) * 29);
  return { ...rest, priority };
}

export function auditImprovements(facts: ImprovementFacts, policy = IMPROVEMENT_POLICY): ImprovementFinding[] {
  const out: ImprovementFinding[] = [];
  const p = policy;

  // 1 · agents that fail too often (the code agent reproduces them in SANDBOX)
  for (const a of facts.agents) {
    if (a.total < p.minRuns) continue;
    const rate = a.failed / a.total;
    if (rate < p.failureRate.warn) continue;
    out.push(finding({
      key: `agent-failures:${a.agent}`, rule: "AGENT_FAILURES", area: "AGENTS", kind: "CODE",
      severity: rate >= p.failureRate.high ? "HIGH" : "MEDIUM", magnitude: rate,
      title: `El agente ${a.agent} falla en el ${pct(rate)} de sus ejecuciones`,
      detail: `${a.failed} de ${a.total} ejecuciones fallidas en los últimos ${p.windowDays} días.${a.topError ? ` Error más repetido: «${a.topError}».` : ""}`,
      recommendation: "Reproducir el fallo con la misma tarea en SANDBOX, corregir la herramienta o el playbook y añadir un test.",
      owner: "CTO (agente de código)", href: "/agentes", evidence: { runs: a.total, failed: a.failed, rate, topError: a.topError ?? null },
    }));
  }

  // 2 · swarm sources: contract breaches mean the mapping of a real actor differs
  for (const s of facts.swarm) {
    if (s.contractFailures >= p.contractHigh) {
      out.push(finding({
        key: `swarm-contract:${s.agentKey}`, rule: "SWARM_CONTRACT", area: "SWARM", kind: "CODE", severity: "HIGH",
        magnitude: s.contractFailures / Math.max(1, s.total),
        title: `El scout ${s.agentKey} incumple su contrato de datos`,
        detail: `${s.contractFailures} misiones en ${p.windowDays} días con «Contrato de datos…»: esa fuente no puntúa hasta ajustar el mapeo.${s.topError ? ` Último: «${s.topError}».` : ""}`,
        recommendation: "Añadir el alias del campo en el normalizador y en contracts.ts de la fuente (test sobre la captura real).",
        owner: "Head of Market Intelligence → CTO", href: "/conexiones", evidence: { tasks: s.total, contractFailures: s.contractFailures },
      }));
      continue;
    }
    if (s.total >= p.minRuns && s.failed / s.total >= p.failureRate.warn) {
      const rate = s.failed / s.total;
      out.push(finding({
        key: `swarm-failures:${s.agentKey}`, rule: "SWARM_FAILURES", area: "SWARM", kind: "CODE",
        severity: rate >= p.failureRate.high ? "HIGH" : "MEDIUM", magnitude: rate,
        title: `El scout ${s.agentKey} falla en el ${pct(rate)} de las misiones`,
        detail: `${s.failed} de ${s.total} tareas fallidas.${s.topError ? ` Error más repetido: «${s.topError}».` : ""}`,
        recommendation: "Revisar credenciales en /conexiones; si están bien, reproducir con la palabra clave de la misión y corregir el conector.",
        owner: "Head of Market Intelligence → CTO", href: "/sala-de-juntas", evidence: { tasks: s.total, failed: s.failed, rate },
      }));
    }
  }

  // 3 · readiness: a source whose real data differs from what the system reads
  for (const r of facts.readiness) {
    if (r.status !== "MISMATCH" && r.status !== "FAILED") continue;
    const mismatch = r.status === "MISMATCH";
    out.push(finding({
      key: `readiness:${r.key}`, rule: mismatch ? "READINESS_MISMATCH" : "READINESS_FAILED", area: "CONNECTIONS",
      kind: mismatch ? "CODE" : "DATA", severity: mismatch ? "HIGH" : "MEDIUM", magnitude: 0.5,
      title: mismatch ? `Los datos reales de ${r.key} no tienen el formato que lee el sistema` : `La comprobación de arranque de ${r.key} falló`,
      detail: r.summary,
      recommendation: mismatch
        ? "Grabar una captura anonimizada (pnpm ops:readiness --record), ajustar el mapeo con --replay hasta READY. No decidir con esa fuente mientras tanto."
        : "Revisar claves y permisos de la fuente y volver a «Comprobar datos».",
      owner: mismatch ? "CTO (agente de código)" : "CEO (claves)", href: "/conexiones", evidence: { status: r.status, checkedAt: r.checkedAt },
    }));
  }

  // 4 · forecast vs reality (from the latest calibration)
  if (facts.forecast && facts.forecast.mature >= p.forecast.minMature) {
    for (const field of Object.keys(FORECAST) as ForecastField[]) {
      const bias = facts.forecast.bias[field];
      if (bias === null || bias === undefined) continue;
      const def = FORECAST[field];
      const limit = p.forecast[field];
      const bad = def.worse === "low" ? bias <= limit : bias >= limit;
      if (!bad) continue;
      const size = Math.abs(bias) / Math.abs(limit);
      const show = def.relative ? pct(Math.abs(bias)) : pp(Math.abs(bias));
      out.push(finding({
        key: `forecast:${field}`, rule: "FORECAST_BIAS", area: "FORECAST", kind: field === "netMargin" || field === "roi" ? "POLICY" : "DATA",
        severity: size >= 2 ? "HIGH" : "MEDIUM", magnitude: clamp((size - 1) / 2, 0, 1),
        title: `La previsión de ${def.label} es optimista en ${show}`,
        detail: `Sesgo medio (real − previsto) ${def.relative ? pct(bias) : pp(bias)} en ${facts.forecast.mature} lanzamientos maduros.`,
        recommendation: def.fix,
        owner: field === "netMargin" || field === "roi" ? "CEO (política)" : "Head of Product & Supply Chain", href: "/aprendizaje",
        evidence: { bias, mature: facts.forecast.mature, calibrationId: facts.forecast.calibrationId },
      }));
    }
  }

  // 5 · decisions the CEO left waiting
  if (facts.calibrationPending) {
    const waited = days(facts.calibrationPending.createdAt, facts.now);
    if (waited >= p.staleDecisionDays) out.push(finding({
      key: "decision:calibration", rule: "CALIBRATION_PENDING", area: "FORECAST", kind: "DECISION", severity: "MEDIUM",
      magnitude: clamp(waited / 30, 0, 1),
      title: `Una propuesta de calibración espera tu decisión desde hace ${Math.floor(waited)} días`,
      detail: "Mientras no se decida, las evaluaciones nuevas siguen con la política anterior.",
      recommendation: "Revisar la propuesta y la sombra sobre el pipeline en /aprendizaje: aceptar o rechazar con nota.",
      owner: "CEO", href: "/aprendizaje", evidence: { calibrationId: facts.calibrationPending.id, days: Math.floor(waited) },
    }));
  }
  const tacos = facts.sales.awaitingTacos.filter((r) => days(r.readAt, facts.now) >= p.staleDecisionDays);
  if (tacos.length) out.push(finding({
    key: "decision:tacos", rule: "TACOS_PENDING", area: "SALES", kind: "DECISION", severity: "MEDIUM", magnitude: clamp(tacos.length / 5, 0, 1),
    title: `${tacos.length} lectura${tacos.length === 1 ? "" : "s"} de ventas esperan tu TACoS desde hace más de ${p.staleDecisionDays} días`,
    detail: tacos.map((r) => `${r.product} (${r.marketplace})`).join(" · "),
    recommendation: "Confirmar el resultado en /aprendizaje: sin él, la calibración no aprende de esos lanzamientos.",
    owner: "CEO", href: "/aprendizaje", evidence: { readings: tacos.length },
  }));

  // 6 · sales readings that keep failing or stay incomplete
  for (const r of facts.sales.notReady) {
    const failed = r.status === "FAILED";
    out.push(finding({
      key: `sales:${r.trackingId}`, rule: failed ? "SALES_FAILED" : "SALES_INCOMPLETE", area: "SALES", kind: failed ? "CODE" : "DATA",
      severity: failed ? "HIGH" : "MEDIUM", magnitude: 0.4,
      title: `La lectura de ventas de ${r.product} (${r.marketplace}) ${failed ? "falla" : "queda incompleta"}`,
      detail: r.reason ?? "Sin motivo registrado.",
      recommendation: failed ? "Revisar el conector de ventas con la captura de la cuenta y corregir el mapeo." : "Completar lo que falta (evaluación con ese marketplace, id externo o tarifas).",
      owner: failed ? "CTO (agente de código)" : "CEO", href: "/aprendizaje", evidence: { status: r.status },
    }));
  }

  // 7 · alerts: recurring causes and unattended criticals
  for (const a of facts.alerts.recurring) {
    // a state alert that simply stays on is one episode, however many syncs saw it (that is not a cause that comes back)
    const times = a.stateful ? (a.episodes ?? 1) : a.occurrences;
    if (times < p.recurringOccurrences) continue;
    out.push(finding({
      key: `alert-recurring:${a.key}`, rule: "ALERT_RECURRING", area: "ALERTS", kind: "DATA", severity: "MEDIUM",
      magnitude: clamp(times / 10, 0, 1),
      title: `Alerta repetida ${times} veces: ${a.title}`,
      detail: a.stateful
        ? `Tipo ${a.kind}. Se ha cerrado sola y ha vuelto ${times - 1} vez/veces: la condición va y viene.`
        : `Tipo ${a.kind}. Se marca como vista pero la causa vuelve.`,
      recommendation: "Atacar la causa (precio, proveedor, listing) o, si es ruido, proponer subir el umbral de la política de alertas.",
      owner: "CEO", href: "/alertas", evidence: { occurrences: a.occurrences, kind: a.kind, ...(a.stateful ? { episodes: times } : {}) },
    }));
  }
  const stale = facts.alerts.openCritical.filter((a) => days(a.firstSeenAt, facts.now) >= p.staleDecisionDays);
  if (stale.length) out.push(finding({
    key: "alerts:critical-unattended", rule: "CRITICAL_UNATTENDED", area: "ALERTS", kind: "DECISION", severity: "HIGH",
    magnitude: clamp(stale.length / 5, 0, 1),
    title: `${stale.length} alerta${stale.length === 1 ? "" : "s"} crítica${stale.length === 1 ? "" : "s"} sin atender más de ${p.staleDecisionDays} días`,
    detail: stale.slice(0, 5).map((a) => a.title).join(" · "),
    recommendation: "Revisarlas en /alertas: marcarlas vistas no basta si siguen abiertas.",
    owner: "CEO", href: "/alertas", evidence: { alerts: stale.length },
  }));

  // 8 · scheduled jobs that fail
  for (const j of facts.jobs) {
    if (j.total < 2) continue;
    const rate = j.failed / j.total;
    if (rate < p.failureRate.warn) continue;
    out.push(finding({
      key: `job-failures:${j.kind}`, rule: "JOB_FAILURES", area: "JOBS", kind: "CODE",
      severity: rate >= p.failureRate.high ? "HIGH" : "MEDIUM", magnitude: rate,
      title: `El trabajo ${j.kind} falla en el ${pct(rate)} de las ejecuciones`,
      detail: `${j.failed} de ${j.total} en ${p.windowDays} días.${j.lastError ? ` Último error: «${j.lastError}».` : ""}`,
      recommendation: "Reproducir el trabajo con la CLI (pnpm ops:…) y corregir el paso que falla; añadir un test.",
      owner: "CTO (agente de código)", href: "/operaciones", evidence: { runs: j.total, failed: j.failed, rate },
    }));
  }

  // 9 · data the Gatekeeper keeps lacking
  if (facts.evaluations.latest >= p.minEvaluations) {
    for (const [metric, missing] of Object.entries(facts.evaluations.missingByMetric).sort(([a], [b]) => a.localeCompare(b))) {
      const share = missing / facts.evaluations.latest;
      if (share < p.missingDataShare) continue;
      const def = METRIC_DATA[metric] ?? { label: metric, fix: "Completar el dato en el formulario." };
      out.push(finding({
        key: `missing-data:${metric}`, rule: "MISSING_DATA", area: "PIPELINE", kind: "DATA",
        severity: share >= 0.6 ? "HIGH" : "MEDIUM", magnitude: share,
        title: `${def.label}: falta el dato en el ${pct(share)} de las evaluaciones`,
        detail: `${missing} de ${facts.evaluations.latest} productos (última evaluación). Una métrica sin datos puntúa 0 y el veredicto no puede ser PASS.`,
        recommendation: def.fix,
        owner: "CEO / analistas", href: "/nichos", evidence: { missing, evaluations: facts.evaluations.latest, share },
      }));
    }
  }

  // 10 · evaluations of active products that are old
  if (facts.evaluations.stale.length) {
    const n = facts.evaluations.stale.length;
    out.push(finding({
      key: "pipeline:stale-evaluations", rule: "STALE_EVALUATIONS", area: "PIPELINE", kind: "DATA",
      severity: n >= 5 ? "MEDIUM" : "LOW", magnitude: clamp(n / 10, 0, 1),
      title: `${n} producto${n === 1 ? "" : "s"} activo${n === 1 ? "" : "s"} con la evaluación de hace más de ${p.staleEvaluationDays} días`,
      detail: facts.evaluations.stale.slice(0, 6).map((s) => `${s.name} (${s.stage})`).join(" · "),
      recommendation: "Re-evaluar con los datos de hoy (sincronizar tarifas o volver a enviar el formulario).",
      owner: "CEO / analistas", href: "/nichos", evidence: { products: n },
    }));
  }

  return out.sort((a, b) => b.priority - a.priority || a.key.localeCompare(b.key));
}

// ─── Persistence rules (pure) ────────────────────────────────────────────────────────

export type ImprovementStatus = "OPEN" | "ACCEPTED" | "DISMISSED" | "RESOLVED";
export interface StoredImprovement { key: string; status: ImprovementStatus }
export interface ImprovementPlan {
  create: ImprovementFinding[];
  /** Still present: refresh the evidence; `reopen` when it had resolved itself. */
  refresh: Array<{ finding: ImprovementFinding; reopen: boolean }>;
  /** Condition gone: resolve. */
  resolve: string[];
}

export function reconcileImprovements(existing: StoredImprovement[], found: ImprovementFinding[]): ImprovementPlan {
  const byKey = new Map(existing.map((e) => [e.key, e]));
  const foundKeys = new Set(found.map((f) => f.key));
  const plan: ImprovementPlan = { create: [], refresh: [], resolve: [] };
  for (const f of found) {
    const e = byKey.get(f.key);
    if (!e) plan.create.push(f);
    else plan.refresh.push({ finding: f, reopen: e.status === "RESOLVED" });
  }
  for (const e of existing) if (e.status !== "RESOLVED" && !foundKeys.has(e.key)) plan.resolve.push(e.key);
  plan.resolve.sort();
  return plan;
}

/** Plain-text backlog (CLI, the code agent's report). */
export function improvementDigest(findings: ImprovementFinding[], max = 10): string {
  if (!findings.length) return "Sin mejoras pendientes: nada se repite ni se desvía por encima de los umbrales.";
  return findings.slice(0, max).map((f, i) => `${i + 1}. [${f.severity} · ${f.priority}] ${f.title}\n   → ${f.recommendation} (${f.owner})`).join("\n");
}

