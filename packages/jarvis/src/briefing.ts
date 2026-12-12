import type { DepartmentAgent } from "@evolvix/agents";
import { DEFAULT_POLICY, type GatekeeperPolicy } from "@evolvix/gatekeeper";
import type { LearningNotice, PipelineProduct, PipelineStage, RecentRun } from "./data.js";
import { isoDate, num, pct } from "./format.js";
import { JARVIS_POLICY, type JarvisPolicy } from "./policy.js";

export interface BriefingItem {
  title: string;
  detail: string;
  severity: "INFO" | "WARN" | "CRITICAL";
  productId?: string;
  evaluationId?: string;
  runId?: string;
}
export interface NextStep extends BriefingItem { owner: DepartmentAgent | "CEO" }

export interface Briefing {
  date: string;
  asOf: string;
  policyVersion: string;
  headline: string;
  counts: { products: number; awaitingDecision: number; inExecution: number; rejected: number };
  opportunities: Array<BriefingItem & { score: number; verdict: string }>;
  alerts: BriefingItem[];
  nextSteps: NextStep[];
}

const CLOSED: PipelineStage[] = ["REJECTED", "ARCHIVED"];
const EXECUTION: PipelineStage[] = ["APPROVED", "SOURCING", "COMPLIANCE", "LISTING", "LAUNCHED"];
const STAGE_STEP: Partial<Record<PipelineStage, { owner: DepartmentAgent; action: string }>> = {
  APPROVED: { owner: "SOURCING", action: "Lanzar RFQ a proveedores y cerrar landed cost y MOQ" },
  SOURCING: { owner: "COMPLIANCE", action: "Cerrar certificaciones y etiquetado antes del pedido" },
  COMPLIANCE: { owner: "LISTING", action: "Preparar listing y guiones TikTok con las keywords validadas" },
  LISTING: { owner: "MEDIA_BUYER", action: "Preparar el lanzamiento PPC y la campaña de afiliados" },
  LAUNCHED: { owner: "CFO", action: "Revisar rentabilidad real frente al escandallo" },
};

/** A product waits for the CEO when it is in REVIEW and has no decision after its latest evaluation. */
export function awaitsDecision(p: PipelineProduct): boolean {
  if (p.stage !== "REVIEW" || !p.latest) return false;
  return !p.lastDecision || p.lastDecision.decidedAt < p.latest.evaluatedAt;
}

/**
 * Daily briefing — a pure function of the pipeline, recent agent runs and the policies:
 * opportunities (best active candidates), alerts (knockouts, margin erosion, margin near the
 * floor, incomplete economics, stale evaluations, failed agent runs) and next steps per owner.
 */
export function buildBriefing(
  products: PipelineProduct[], runs: RecentRun[], asOf: Date,
  gk: GatekeeperPolicy = DEFAULT_POLICY, policy: JarvisPolicy = JARVIS_POLICY, learning: LearningNotice | null = null,
): Briefing {
  const b = policy.briefing;
  const active = products.filter((p) => !CLOSED.includes(p.stage));
  const awaiting = active.filter(awaitsDecision);

  const opportunities = active
    .filter((p) => p.latest && p.latest.verdict !== "REJECT")
    .sort((x, y) => y.latest!.totalScore - x.latest!.totalScore || x.name.localeCompare(y.name))
    .slice(0, b.maxOpportunities)
    .map((p) => {
      const l = p.latest!;
      const econ = l.primary ? ` · margen ${pct(l.primary.netMargin)} · ROI ${pct(l.primary.roi, 0)}` : "";
      return {
        title: p.name, productId: p.productId, evaluationId: l.evaluationId, severity: "INFO" as const,
        score: l.totalScore, verdict: l.verdict,
        detail: `${num(l.totalScore, 1)}/100 · ${l.verdict}${econ} · ${STAGE_LABEL[p.stage]}`,
      };
    });

  const alerts: BriefingItem[] = [];
  for (const p of active) {
    const l = p.latest;
    if (!l) continue;
    const ref = { productId: p.productId, evaluationId: l.evaluationId };
    for (const k of l.knockouts) alerts.push({ ...ref, severity: "CRITICAL", title: `Knockout en ${p.name}`, detail: k });
    const prev = p.previous?.primary;
    if (l.primary && prev && prev.marketplace === l.primary.marketplace && prev.netMargin - l.primary.netMargin >= b.marginErosionPts) {
      alerts.push({ ...ref, severity: "WARN", title: `Erosión de margen en ${p.name}`, detail: `Margen neto ${pct(prev.netMargin)} → ${pct(l.primary.netMargin)} entre las dos últimas evaluaciones.` });
    }
    if (l.primary && l.primary.netMargin >= gk.unitEconomics.minNetMargin && l.primary.netMargin < gk.unitEconomics.minNetMargin + b.marginBufferPts) {
      alerts.push({ ...ref, severity: "WARN", title: `Margen al límite en ${p.name}`, detail: `Margen neto ${pct(l.primary.netMargin)}, a menos de ${pct(b.marginBufferPts, 0)} del mínimo (${pct(gk.unitEconomics.minNetMargin, 0)}).` });
    }
    if (l.primary && !l.primary.complete) {
      alerts.push({ ...ref, severity: "WARN", title: `Unit economics incompletos en ${p.name}`, detail: `Faltan tarifas en ${l.primary.marketplace}: el margen no es definitivo.` });
    }
    if (EXECUTION.includes(p.stage)) {
      for (const w of l.warnings) alerts.push({ ...ref, severity: "WARN", title: `Alerta activa en ${p.name}`, detail: w });
      const ageDays = (asOf.getTime() - new Date(l.evaluatedAt).getTime()) / 86_400_000;
      if (ageDays > b.staleEvaluationDays) {
        alerts.push({ ...ref, severity: "INFO", title: `Evaluación antigua de ${p.name}`, detail: `Última evaluación hace ${Math.floor(ageDays)} días: reevaluar con datos frescos.` });
      }
    }
  }
  const since = asOf.getTime() - b.failedRunsWindowHours * 3_600_000;
  for (const r of runs) {
    if (r.status !== "FAILED" || new Date(r.startedAt).getTime() < since) continue;
    alerts.push({ runId: r.runId, severity: "WARN", title: `Falló ${AGENT_NAME[r.agent]}${r.productName ? ` (${r.productName})` : ""}`, detail: r.error ?? r.task });
  }
  const rank = { CRITICAL: 0, WARN: 1, INFO: 2 };
  alerts.sort((x, y) => rank[x.severity] - rank[y.severity]);

  const nextSteps: NextStep[] = [];
  // F11: the learning loop waits on the CEO — a calibration to accept or reject, launch readings without TACoS
  const cal = learning?.pendingCalibration;
  if (cal) {
    nextSteps.push({ owner: "CEO", severity: "WARN", title: `Decidir la calibración ${cal.version}`,
      detail: `Los resultados reales de los lanzamientos proponen ${cal.changes} cambio(s) en la política del Gatekeeper. Nada se aplica hasta que la aceptes en Aprendizaje.` });
  }
  for (const r of learning?.awaitingTacos ?? []) {
    const fromAds = r.suggestedTacos !== undefined && r.suggestedTacos !== null;
    nextSteps.push({ owner: "CEO", severity: "INFO", productId: r.productId, title: `Confirmar el TACoS de ${r.name} (${r.marketplace})`,
      detail: fromAds
        ? `Ventas y publicidad leídas el ${isoDate(new Date(r.readAt))}: Amazon Ads da un TACoS de ${pct(r.suggestedTacos!)} (Sponsored Products); confírmalo para registrar el resultado del lanzamiento.`
        : `Ventas leídas el ${isoDate(new Date(r.readAt))}: falta el gasto en publicidad para registrar el resultado del lanzamiento.` });
  }
  for (const p of awaiting) {
    const l = p.latest!;
    nextSteps.push({ owner: "CEO", severity: "WARN", productId: p.productId, evaluationId: l.evaluationId, title: `Decidir sobre ${p.name}`, detail: `${l.verdict} con ${num(l.totalScore, 1)}/100. ${l.verdictReasons[0] ?? ""}`.trim() });
    if (l.missingData.length) {
      nextSteps.push({ owner: "HUNTER", severity: "INFO", productId: p.productId, evaluationId: l.evaluationId, title: `Completar datos de ${p.name}`, detail: `Métricas sin datos completos: ${l.missingData.join(", ")}.` });
    }
  }
  for (const p of active) {
    const s = STAGE_STEP[p.stage];
    if (s) nextSteps.push({ owner: s.owner, severity: "INFO", productId: p.productId, ...(p.latest ? { evaluationId: p.latest.evaluationId } : {}), title: `${s.action}: ${p.name}`, detail: `Fase actual: ${STAGE_LABEL[p.stage]}.` });
  }

  const counts = {
    products: products.length,
    awaitingDecision: awaiting.length,
    inExecution: products.filter((p) => EXECUTION.includes(p.stage)).length,
    rejected: products.filter((p) => p.stage === "REJECTED").length,
  };
  const critical = alerts.filter((a) => a.severity !== "INFO").length;
  const headline = [
    `${counts.awaitingDecision} producto(s) esperan tu decisión`,
    `${critical} alerta(s)`,
    `${opportunities.length} oportunidad(es) activas`,
  ].join(" · ");
  return { date: isoDate(asOf), asOf: asOf.toISOString(), policyVersion: `${policy.version}+${gk.version}`, headline, counts, opportunities, alerts, nextSteps };
}

export const STAGE_LABEL: Record<PipelineStage, string> = {
  DISCOVERED: "Descubierto", SCREENING: "En cribado", REVIEW: "Pendiente de decisión", APPROVED: "Aprobado",
  SOURCING: "Sourcing", COMPLIANCE: "Compliance", LISTING: "Listing", LAUNCHED: "Lanzado", REJECTED: "Rechazado", ARCHIVED: "Archivado",
};

export const AGENT_NAME: Record<DepartmentAgent | "JARVIS", string> = {
  JARVIS: "Jarvis", HUNTER: "Agente Hunter", SOURCING: "Agente Sourcing", COMPLIANCE: "Agente Compliance",
  LISTING: "Agente Listing", MEDIA_BUYER: "Agente Media Buyer", CFO: "Agente CFO",
};
