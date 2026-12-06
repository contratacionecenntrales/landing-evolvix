import { sha256 } from "@evolvix/gatekeeper";
import { INTEL_POLICY, type IntelPolicy } from "../policy.js";

/**
 * Head of Product & Supply Chain (level 2). Consolidates the reports of Sourcing, CFO and Compliance on
 * one evaluated product into a Supply Brief for Jarvis: vetoes, contradictions between their figures,
 * launch conditions and the key numbers. Pure and deterministic: the rules live in `policy.supply`.
 */
export const SUPPLY_MANAGER_KEY = "HEAD_PRODUCT_SUPPLY";
export const SUPPLY_ANALYSTS = ["SOURCING", "CFO", "COMPLIANCE"] as const;
export type SupplyAnalyst = (typeof SUPPLY_ANALYSTS)[number];

export interface SupplyGatekeeperView {
  evaluationId: string;
  productName: string;
  verdict: "PASS" | "REVIEW" | "REJECT";
  totalScore: number;
  knockouts: string[];
  /** Primary marketplace economics from the evaluation. */
  primary: { marketplace: string; currency: string; netMargin: number; roi: number } | null;
  /** Gatekeeper thresholds (knockouts) the brief compares against. */
  thresholds: { minNetMargin: number; minRoi: number };
}

export interface SupplyAnalystReport {
  agent: SupplyAnalyst;
  runId: string;
  status: "SUCCEEDED" | "FAILED";
  recommendation: "GO" | "NO_GO" | "REVIEW" | "INFO" | null;
  confidence: number | null;
  summary: string | null;
  findings: Array<{ title: string; severity: "INFO" | "WARN" | "CRITICAL"; detail: string }>;
  metrics: Record<string, number>;
  actions: Array<{ owner: string; action: string; priority: "P1" | "P2" | "P3" }>;
  error: string | null;
}

export type SupplyConflictType =
  | "GATEKEEPER_VETO" | "COMPLIANCE_VETO" | "ECONOMICS_VETO" | "SOURCING_VETO"
  | "MARGIN_MISMATCH" | "MARGIN_BELOW_MIN" | "LEAD_TIME" | "FX_FRAGILE" | "CRITICAL_FINDING" | "MISSING_ANALYST";

export interface SupplyConflict {
  id: string;
  type: SupplyConflictType;
  title: string;
  positions: Array<{ agentKey: string; says: string }>;
  resolution: string;
  /** VETO → NO_GO · CONDITION/FLAGGED → REVIEW · NOTED → informative. */
  effect: "VETO" | "CONDITION" | "FLAGGED" | "NOTED";
}

export interface SupplyBrief {
  managerKey: typeof SUPPLY_MANAGER_KEY;
  evaluationId: string;
  productName: string;
  generatedAt: string;
  policyVersion: string;
  recommendation: "GO" | "NO_GO" | "REVIEW";
  headline: string;
  sources: Array<{ agent: SupplyAnalyst; runId: string; status: "SUCCEEDED" | "FAILED"; recommendation: string | null; confidence: number | null; summary: string | null }>;
  notConsulted: SupplyAnalyst[];
  conflicts: SupplyConflict[];
  /** What must be true before launching: WARN/CRITICAL findings and P1 actions of the analysts. */
  conditions: Array<{ from: string; severity: "WARN" | "CRITICAL" | "ACTION"; text: string }>;
  /** Most conservative figures across sources (margin = minimum seen). */
  keyFigures: {
    currency: string | null;
    netMargin: number | null;
    roi: number | null;
    landedCost: number | null;
    peakCashNeed: number | null;
    leadTimeDays: number | null;
    blockingRequirements: number | null;
    maxUsdAppreciationPct: number | null;
  };
  inputHash: string;
}

const NAME: Record<string, string> = { SOURCING: "Agente Sourcing", CFO: "Agente CFO", COMPLIANCE: "Agente Compliance", GATEKEEPER: "Gatekeeper", HEAD_PRODUCT_SUPPLY: "Head of Product & Supply Chain" };
const REC: Record<string, string> = { GO: "adelante", NO_GO: "no seguir", REVIEW: "revisar", INFO: "informativo" };
const pct = (x: number) => `${(Math.round(x * 1000) / 10).toLocaleString("es-ES")} %`;
const trimDot = (t: string) => t.trim().replace(/[.\s]+$/, "");

export function consolidateProductSupply(
  gk: SupplyGatekeeperView, reports: SupplyAnalystReport[], now: Date, policy: IntelPolicy = INTEL_POLICY,
): SupplyBrief {
  const p = policy.supply;
  const by = new Map(reports.filter((r) => (SUPPLY_ANALYSTS as readonly string[]).includes(r.agent)).map((r) => [r.agent, r]));
  const ok = (a: SupplyAnalyst) => { const r = by.get(a); return r && r.status === "SUCCEEDED" ? r : null; };
  const conflicts: SupplyConflict[] = [];
  const add = (c: Omit<SupplyConflict, "id">) => conflicts.push({ ...c, id: `${c.type}-${conflicts.length + 1}` });
  const says = (a: SupplyAnalyst) => { const r = ok(a)!; return `${REC[r.recommendation ?? "INFO"]}: ${trimDot(r.summary ?? "")}`; };
  const greenLights = SUPPLY_ANALYSTS.filter((a) => ok(a) && ["GO", "INFO"].includes(ok(a)!.recommendation ?? "INFO"));

  // ─── Vetoes (any one is NO_GO; all are recorded) ────────────────────────────
  for (const v of p.vetoOrder) {
    if (v === "GATEKEEPER") {
      if (gk.verdict !== "REJECT") continue;
      add({ type: "GATEKEEPER_VETO", title: "El Gatekeeper rechaza el producto",
        positions: [{ agentKey: "GATEKEEPER", says: `REJECT ${gk.totalScore}/100${gk.knockouts.length ? `: ${gk.knockouts.join("; ")}` : ""}` },
          ...greenLights.map((a) => ({ agentKey: a, says: says(a) }))],
        resolution: "El knockout del 12-Point Gatekeeper prevalece sobre la opinión de los analistas: no se avanza salvo que cambie el candidato y se reevalúe.", effect: "VETO" });
      continue;
    }
    const r = ok(v);
    if (!r || r.recommendation !== "NO_GO") continue;
    const type = v === "COMPLIANCE" ? "COMPLIANCE_VETO" : v === "CFO" ? "ECONOMICS_VETO" : "SOURCING_VETO";
    const resolution = v === "COMPLIANCE"
      ? "Un bloqueo legal o de certificación no se compensa con margen: veto hasta resolver los requisitos bloqueantes."
      : v === "CFO" ? "Si la economía real (caja, divisa, precio mínimo) no aguanta, no se lanza aunque el producto venda."
      : "Sin proveedor viable no hay producto: veto hasta tener una cotización que cumpla.";
    add({ type, title: `${NAME[v]} desaconseja seguir`,
      positions: [{ agentKey: v, says: says(v) }, ...greenLights.filter((a) => a !== v).map((a) => ({ agentKey: a, says: says(a) }))],
      resolution, effect: "VETO" });
  }

  // ─── Figures: compare sources, keep the conservative one ────────────────────
  const margins: Array<{ from: string; value: number }> = [];
  if (gk.primary) margins.push({ from: "GATEKEEPER", value: gk.primary.netMargin });
  for (const a of ["SOURCING", "CFO"] as const) { const m = ok(a)?.metrics.netMargin; if (typeof m === "number") margins.push({ from: a, value: m }); }
  const minMargin = margins.length ? margins.reduce((x, y) => (y.value < x.value ? y : x)) : null;
  const maxMargin = margins.length ? margins.reduce((x, y) => (y.value > x.value ? y : x)) : null;
  if (minMargin && maxMargin && maxMargin.value - minMargin.value > p.marginTolerance) {
    add({ type: "MARGIN_MISMATCH", title: "Los márgenes no cuadran entre fuentes",
      positions: margins.map((m) => ({ agentKey: m.from, says: `margen neto ${pct(m.value)}` })),
      resolution: `Diferencia de ${pct(maxMargin.value - minMargin.value)} (> ${pct(p.marginTolerance)}): suele ser la cotización real frente a la del candidato. ` +
        `Se toma el más conservador (${pct(minMargin.value)}, ${NAME[minMargin.from]}) y se pide actualizar la evaluación con la cotización.`, effect: "FLAGGED" });
  }
  if (minMargin && minMargin.value < gk.thresholds.minNetMargin && gk.verdict !== "REJECT") {
    add({ type: "MARGIN_BELOW_MIN", title: "El margen conservador cae bajo el mínimo",
      positions: [{ agentKey: minMargin.from, says: `margen ${pct(minMargin.value)} < mínimo ${pct(gk.thresholds.minNetMargin)}` }],
      resolution: "Condición de lanzamiento: renegociar el coste o subir el precio hasta superar el mínimo de la política, y reevaluar.", effect: "CONDITION" });
  }
  const leadTime = ok("SOURCING")?.metrics.bestQuoteLeadTimeDays ?? null;
  if (leadTime !== null && leadTime > p.maxQuoteLeadTimeDays) {
    add({ type: "LEAD_TIME", title: "Plazo de fabricación largo",
      positions: [{ agentKey: "SOURCING", says: `mejor cotización a ${leadTime} días` }],
      resolution: `Más de ${p.maxQuoteLeadTimeDays} días: lanzar con stock de seguridad o buscar un segundo proveedor antes de comprometer fechas.`, effect: "CONDITION" });
  }
  const fx = ok("CFO")?.metrics.maxUsdAppreciationPct ?? null;
  if (fx !== null && fx < p.minFxBufferPct) {
    add({ type: "FX_FRAGILE", title: "Margen frágil ante la divisa",
      positions: [{ agentKey: "CFO", says: `el margen aguanta solo un ${fx} % de apreciación del USD` }],
      resolution: `Por debajo del ${p.minFxBufferPct} %: cubrir el tipo de cambio o subir el precio antes de pagar el lote.`, effect: "CONDITION" });
  }
  for (const a of SUPPLY_ANALYSTS) {
    const r = ok(a);
    if (!r || r.recommendation !== "GO") continue;
    const crit = r.findings.filter((f) => f.severity === "CRITICAL");
    if (crit.length) {
      add({ type: "CRITICAL_FINDING", title: `${NAME[a]} da luz verde con un hallazgo crítico`,
        positions: [{ agentKey: a, says: crit.map((f) => f.title).join("; ") }],
        resolution: "Un hallazgo crítico no puede convivir con un GO sin explicación: se revisa antes de aprobar.", effect: "FLAGGED" });
    }
  }
  for (const a of SUPPLY_ANALYSTS) {
    const r = by.get(a);
    if (r && r.status === "FAILED") {
      add({ type: "MISSING_ANALYST", title: `${NAME[a]} no entregó informe`, positions: [{ agentKey: a, says: r.error ?? "sin informe" }],
        resolution: "Sin su análisis la consolidación queda incompleta: como mucho «revisar».", effect: "FLAGGED" });
    }
  }

  // ─── Verdict ────────────────────────────────────────────────────────────────
  const recommendation: SupplyBrief["recommendation"] = conflicts.some((c) => c.effect === "VETO") ? "NO_GO"
    : gk.verdict === "PASS" && !conflicts.some((c) => c.effect === "CONDITION" || c.effect === "FLAGGED")
      && SUPPLY_ANALYSTS.every((a) => !by.has(a) || ["GO", "INFO"].includes(ok(a)?.recommendation ?? "")) ? "GO"
    : "REVIEW";

  const conditions: SupplyBrief["conditions"] = [];
  for (const a of SUPPLY_ANALYSTS) {
    const r = ok(a);
    if (!r) continue;
    for (const f of r.findings) if (f.severity !== "INFO") conditions.push({ from: a, severity: f.severity, text: `${f.title}: ${trimDot(f.detail)}` });
    for (const x of r.actions) if (x.priority === "P1") conditions.push({ from: a, severity: "ACTION", text: `${x.owner === "CEO" ? "CEO" : NAME[x.owner] ?? x.owner}: ${trimDot(x.action)}` });
  }
  const seen = new Set<string>();
  const dedup = conditions.filter((c) => (seen.has(c.text) ? false : (seen.add(c.text), true)));

  const metric = (k: string, order: SupplyAnalyst[] = ["CFO", "SOURCING", "COMPLIANCE"]) => {
    for (const a of order) { const v = ok(a)?.metrics[k]; if (typeof v === "number") return v; }
    return null;
  };
  const notConsulted = SUPPLY_ANALYSTS.filter((a) => !by.has(a));
  const label = { GO: "adelante", NO_GO: "no seguir", REVIEW: "revisar con condiciones" }[recommendation];
  const vetoes = conflicts.filter((c) => c.effect === "VETO").length;
  const flags = conflicts.filter((c) => c.effect !== "VETO" && c.effect !== "NOTED").length;
  const headline = `${gk.productName}: ${label}` +
    ` · ${SUPPLY_ANALYSTS.length - notConsulted.length}/${SUPPLY_ANALYSTS.length} analistas` +
    (vetoes ? ` · ${vetoes} veto(s)` : "") + (flags ? ` · ${flags} punto(s) a resolver` : "") +
    (minMargin ? ` · margen conservador ${pct(minMargin.value)}` : "") +
    (notConsulted.length ? ` · sin consultar: ${notConsulted.map((a) => NAME[a]!.replace("Agente ", "")).join(", ")}` : "");

  const sources = SUPPLY_ANALYSTS.flatMap((a) => {
    const r = by.get(a);
    return r ? [{ agent: a, runId: r.runId, status: r.status, recommendation: r.recommendation, confidence: r.confidence, summary: r.summary }] : [];
  });
  return {
    managerKey: SUPPLY_MANAGER_KEY, evaluationId: gk.evaluationId, productName: gk.productName,
    generatedAt: now.toISOString(), policyVersion: policy.version, recommendation, headline, sources, notConsulted, conflicts, conditions: dedup,
    keyFigures: {
      currency: gk.primary?.currency ?? null, netMargin: minMargin?.value ?? null,
      roi: [gk.primary?.roi, ok("CFO")?.metrics.roi, ok("SOURCING")?.metrics.roi].filter((x): x is number => typeof x === "number").reduce<number | null>((m, x) => (m === null || x < m ? x : m), null),
      landedCost: metric("landedCost", ["SOURCING", "CFO"]), peakCashNeed: metric("peakCashNeed"), leadTimeDays: leadTime,
      blockingRequirements: metric("blocking", ["COMPLIANCE"]), maxUsdAppreciationPct: fx,
    },
    inputHash: sha256({ gk, reports: reports.map((r) => ({ agent: r.agent, runId: r.runId, status: r.status, recommendation: r.recommendation, metrics: r.metrics })) }),
  };
}
