import { sha256 } from "@evolvix/gatekeeper";
import { INTEL_POLICY, type IntelPolicy } from "../policy.js";
import type { SupplyAnalystReport, SupplyGatekeeperView } from "./product-supply.js";

/**
 * Head of Growth & Launch (level 2). Consolidates the reports of Listing/CRO and Media Buyer on one evaluated
 * product into a Growth Brief for Jarvis: is the launch ready (listing compliant, keywords covered, PPC with
 * room under break-even ACOS, affiliate cushion on TikTok, budget the batch can carry)? Pure and deterministic:
 * the rules live in `policy.growth`.
 */
export const GROWTH_MANAGER_KEY = "HEAD_GROWTH";
export const GROWTH_ANALYSTS = ["LISTING", "MEDIA_BUYER"] as const;
export type GrowthAnalyst = (typeof GROWTH_ANALYSTS)[number];

export interface GrowthGatekeeperView extends SupplyGatekeeperView {
  /** The candidate sells (or plans to sell) on TikTok Shop: affiliate cushion matters. */
  sellsOnTikTok: boolean;
  /** Landed cost × units of the first batch, in the primary marketplace currency (null if unknown). */
  inventoryCost: number | null;
}

export type GrowthAnalystReport = Omit<SupplyAnalystReport, "agent"> & { agent: GrowthAnalyst };

export type GrowthConflictType =
  | "GATEKEEPER_VETO" | "LISTING_VETO" | "MEDIA_VETO"
  | "ACOS_ABOVE_BREAKEVEN" | "ACOS_TIGHT" | "KEYWORD_GAP" | "LISTING_POLICY" | "AFFILIATE_SQUEEZE" | "BUDGET_HEAVY"
  | "CRITICAL_FINDING" | "MISSING_ANALYST";

export interface GrowthConflict {
  id: string;
  type: GrowthConflictType;
  title: string;
  positions: Array<{ agentKey: string; says: string }>;
  resolution: string;
  effect: "VETO" | "CONDITION" | "FLAGGED" | "NOTED";
}

export interface GrowthBrief {
  managerKey: typeof GROWTH_MANAGER_KEY;
  evaluationId: string;
  productName: string;
  generatedAt: string;
  policyVersion: string;
  recommendation: "GO" | "NO_GO" | "REVIEW";
  headline: string;
  sources: Array<{ agent: GrowthAnalyst; runId: string; status: "SUCCEEDED" | "FAILED"; recommendation: string | null; confidence: number | null; summary: string | null }>;
  notConsulted: GrowthAnalyst[];
  conflicts: GrowthConflict[];
  conditions: Array<{ from: string; severity: "WARN" | "CRITICAL" | "ACTION"; text: string }>;
  keyFigures: {
    currency: string | null;
    breakEvenAcos: number | null;
    expectedAcos: number | null;
    /** breakEvenAcos − expectedAcos (fraction). */
    acosHeadroom: number | null;
    launchBudget: number | null;
    dailyBudget: number | null;
    keywordCoverage: number | null;
    maxAffiliateCommission: number | null;
    /** launchBudget / inventoryCost. */
    budgetShareOfInventory: number | null;
  };
  inputHash: string;
}

const NAME: Record<string, string> = { LISTING: "Agente Listing", MEDIA_BUYER: "Agente Media Buyer", GATEKEEPER: "Gatekeeper", CFO: "Agente CFO", SOURCING: "Agente Sourcing", COMPLIANCE: "Agente Compliance" };
const REC: Record<string, string> = { GO: "adelante", NO_GO: "no seguir", REVIEW: "revisar", INFO: "informativo" };
const pct = (x: number) => `${(Math.round(x * 1000) / 10).toLocaleString("es-ES")} %`;
const trimDot = (t: string) => t.trim().replace(/[.\s]+$/, "");

export function consolidateGrowthLaunch(
  gk: GrowthGatekeeperView, reports: GrowthAnalystReport[], now: Date, policy: IntelPolicy = INTEL_POLICY,
): GrowthBrief {
  const p = policy.growth;
  const by = new Map(reports.filter((r) => (GROWTH_ANALYSTS as readonly string[]).includes(r.agent)).map((r) => [r.agent, r]));
  const ok = (a: GrowthAnalyst) => { const r = by.get(a); return r && r.status === "SUCCEEDED" ? r : null; };
  const conflicts: GrowthConflict[] = [];
  const add = (c: Omit<GrowthConflict, "id">) => conflicts.push({ ...c, id: `${c.type}-${conflicts.length + 1}` });
  const says = (a: GrowthAnalyst) => { const r = ok(a)!; return `${REC[r.recommendation ?? "INFO"]}: ${trimDot(r.summary ?? "")}`; };
  const greenLights = GROWTH_ANALYSTS.filter((a) => ok(a) && ["GO", "INFO"].includes(ok(a)!.recommendation ?? "INFO"));

  // ─── Vetoes ─────────────────────────────────────────────────────────────────
  for (const v of p.vetoOrder) {
    if (v === "GATEKEEPER") {
      if (gk.verdict !== "REJECT") continue;
      add({ type: "GATEKEEPER_VETO", title: "El Gatekeeper rechaza el producto",
        positions: [{ agentKey: "GATEKEEPER", says: `REJECT ${gk.totalScore}/100${gk.knockouts.length ? `: ${gk.knockouts.join("; ")}` : ""}` },
          ...greenLights.map((a) => ({ agentKey: a, says: says(a) }))],
        resolution: "No se prepara un lanzamiento de un producto con knockout: el plan de growth queda en suspenso hasta reevaluar.", effect: "VETO" });
      continue;
    }
    const r = ok(v);
    if (!r || r.recommendation !== "NO_GO") continue;
    add({ type: v === "LISTING" ? "LISTING_VETO" : "MEDIA_VETO", title: `${NAME[v]} desaconseja lanzar`,
      positions: [{ agentKey: v, says: says(v) }, ...greenLights.filter((a) => a !== v).map((a) => ({ agentKey: a, says: says(a) }))],
      resolution: v === "LISTING" ? "Sin un listing publicable no hay lanzamiento: veto hasta corregirlo."
        : "Si la adquisición no puede ser rentable, el lanzamiento quema caja: veto hasta cambiar precio, coste o canal.", effect: "VETO" });
  }

  // ─── Media Buyer: ACOS, affiliates, budget ──────────────────────────────────
  const m = ok("MEDIA_BUYER")?.metrics ?? {};
  const be = typeof m.breakEvenAcos === "number" ? m.breakEvenAcos : null;
  const exp = typeof m.expectedAcos === "number" ? m.expectedAcos : null;
  const headroom = be !== null && exp !== null ? be - exp : null;
  if (headroom !== null && headroom < 0) {
    add({ type: "ACOS_ABOVE_BREAKEVEN", title: "El PPC de lanzamiento pierde dinero por pedido",
      positions: [{ agentKey: "MEDIA_BUYER", says: `ACOS esperado ${pct(exp!)} > equilibrio ${pct(be!)}` }],
      resolution: "Condición: subir precio, mejorar conversión (listing, imágenes) o lanzar con pujas por debajo del objetivo; si no, cada pedido PPC resta margen.", effect: "CONDITION" });
  } else if (headroom !== null && headroom < p.minAcosHeadroom) {
    add({ type: "ACOS_TIGHT", title: "Poco margen bajo el ACOS de equilibrio",
      positions: [{ agentKey: "MEDIA_BUYER", says: `colchón de ${pct(headroom)} (mínimo ${pct(p.minAcosHeadroom)})` }],
      resolution: "Se lanza, pero con regla de parada estricta a los 14 días y revisión semanal de pujas.", effect: "FLAGGED" });
  }
  if (gk.sellsOnTikTok && ok("MEDIA_BUYER")) {
    const aff = typeof m.maxAffiliateCommission === "number" ? m.maxAffiliateCommission : null;
    if (aff === null || aff < p.minAffiliateCommission) {
      add({ type: "AFFILIATE_SQUEEZE", title: "Sin colchón para afiliados de TikTok",
        positions: [{ agentKey: "MEDIA_BUYER", says: aff === null ? "no admite comisión sin perder el margen mínimo" : `máximo ${pct(aff)} de comisión` }],
        resolution: `Los creadores esperan al menos un ${pct(p.minAffiliateCommission)}: lanzar TikTok solo con contenido propio o revisar precio y coste.`, effect: "CONDITION" });
    }
  }
  const budget = typeof m.launchBudget === "number" ? m.launchBudget : null;
  const budgetShare = budget !== null && gk.inventoryCost ? budget / gk.inventoryCost : null;
  if (budgetShare !== null && budgetShare > p.maxLaunchBudgetShareOfInventory) {
    add({ type: "BUDGET_HEAVY", title: "Presupuesto de lanzamiento pesado frente al lote",
      positions: [{ agentKey: "MEDIA_BUYER", says: `lanzamiento = ${pct(budgetShare)} del coste del inventario` }],
      resolution: `Por encima del ${pct(p.maxLaunchBudgetShareOfInventory)}: el CFO debe aprobarlo de forma explícita o se reparte en fases.`, effect: "CONDITION" });
  }

  // ─── Listing: coverage and policy ───────────────────────────────────────────
  const l = ok("LISTING");
  const cov = typeof l?.metrics.keywordCoverage === "number" ? l.metrics.keywordCoverage : null;
  if (cov !== null && cov < p.minKeywordCoverage) {
    add({ type: "KEYWORD_GAP", title: "El listing no cubre las keywords principales",
      positions: [{ agentKey: "LISTING", says: `cobertura ${pct(cov)} (mínimo ${pct(p.minKeywordCoverage)})` }],
      resolution: "Condición: reescribir título y bullets hasta cubrir las keywords top antes de gastar en PPC.", effect: "CONDITION" });
  }
  if (l && l.recommendation === "REVIEW") {
    const errs = l.findings.filter((f) => f.severity === "CRITICAL");
    add({ type: "LISTING_POLICY", title: "El listing tiene errores de política",
      positions: [{ agentKey: "LISTING", says: errs.length ? errs.map((f) => trimDot(f.detail)).join("; ") : trimDot(l.summary ?? "") }],
      resolution: "Condición: corregir títulos, claims o bytes de backend; un listing suprimido detiene las ventas y el PPC.", effect: "CONDITION" });
  }
  for (const a of GROWTH_ANALYSTS) {
    const r = ok(a);
    if (!r || r.recommendation !== "GO") continue;
    const crit = r.findings.filter((f) => f.severity === "CRITICAL");
    if (crit.length) {
      add({ type: "CRITICAL_FINDING", title: `${NAME[a]} da luz verde con un hallazgo crítico`,
        positions: [{ agentKey: a, says: crit.map((f) => f.title).join("; ") }],
        resolution: "Un hallazgo crítico no puede convivir con un GO sin explicación: se revisa antes de lanzar.", effect: "FLAGGED" });
    }
  }
  for (const a of GROWTH_ANALYSTS) {
    const r = by.get(a);
    if (r && r.status === "FAILED") {
      add({ type: "MISSING_ANALYST", title: `${NAME[a]} no entregó informe`, positions: [{ agentKey: a, says: r.error ?? "sin informe" }],
        resolution: "Sin su análisis el plan de lanzamiento queda incompleto: como mucho «revisar».", effect: "FLAGGED" });
    }
  }

  // ─── Verdict ────────────────────────────────────────────────────────────────
  const recommendation: GrowthBrief["recommendation"] = conflicts.some((c) => c.effect === "VETO") ? "NO_GO"
    : gk.verdict === "PASS" && !conflicts.some((c) => c.effect === "CONDITION" || c.effect === "FLAGGED")
      && GROWTH_ANALYSTS.every((a) => !by.has(a) || ["GO", "INFO"].includes(ok(a)?.recommendation ?? "")) ? "GO"
    : "REVIEW";

  const conditions: GrowthBrief["conditions"] = [];
  for (const a of GROWTH_ANALYSTS) {
    const r = ok(a);
    if (!r) continue;
    for (const f of r.findings) if (f.severity !== "INFO") conditions.push({ from: a, severity: f.severity, text: `${f.title}: ${trimDot(f.detail)}` });
    for (const x of r.actions) if (x.priority === "P1") conditions.push({ from: a, severity: "ACTION", text: `${x.owner === "CEO" ? "CEO" : NAME[x.owner] ?? x.owner}: ${trimDot(x.action)}` });
  }
  const seen = new Set<string>();
  const dedup = conditions.filter((c) => (seen.has(c.text) ? false : (seen.add(c.text), true)));

  const notConsulted = GROWTH_ANALYSTS.filter((a) => !by.has(a));
  const label = { GO: "listo para lanzar", NO_GO: "no lanzar", REVIEW: "lanzar con condiciones" }[recommendation];
  const vetoes = conflicts.filter((c) => c.effect === "VETO").length;
  const flags = conflicts.filter((c) => c.effect !== "VETO" && c.effect !== "NOTED").length;
  const headline = `${gk.productName}: ${label}` +
    ` · ${GROWTH_ANALYSTS.length - notConsulted.length}/${GROWTH_ANALYSTS.length} analistas` +
    (vetoes ? ` · ${vetoes} veto(s)` : "") + (flags ? ` · ${flags} punto(s) a resolver` : "") +
    (headroom !== null ? ` · colchón ACOS ${pct(headroom)}` : "") +
    (notConsulted.length ? ` · sin consultar: ${notConsulted.map((a) => NAME[a]!.replace("Agente ", "")).join(", ")}` : "");

  const sources = GROWTH_ANALYSTS.flatMap((a) => {
    const r = by.get(a);
    return r ? [{ agent: a, runId: r.runId, status: r.status, recommendation: r.recommendation, confidence: r.confidence, summary: r.summary }] : [];
  });
  return {
    managerKey: GROWTH_MANAGER_KEY, evaluationId: gk.evaluationId, productName: gk.productName,
    generatedAt: now.toISOString(), policyVersion: policy.version, recommendation, headline, sources, notConsulted, conflicts, conditions: dedup,
    keyFigures: {
      currency: gk.primary?.currency ?? null, breakEvenAcos: be, expectedAcos: exp, acosHeadroom: headroom, launchBudget: budget,
      dailyBudget: typeof m.dailyBudget === "number" ? m.dailyBudget : null, keywordCoverage: cov,
      maxAffiliateCommission: typeof m.maxAffiliateCommission === "number" ? m.maxAffiliateCommission : null, budgetShareOfInventory: budgetShare,
    },
    inputHash: sha256({ gk, reports: reports.map((r) => ({ agent: r.agent, runId: r.runId, status: r.status, recommendation: r.recommendation, metrics: r.metrics })) }),
  };
}
