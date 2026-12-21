/**
 * F16 · CEO delegado (policy `evolvix-delegation-2026.12`).
 *
 * The CEO delegated the decisions that waited in the inbox. Each cycle the autopilot decides them with fixed,
 * conservative rules, records who decided and why, and every decision can be reverted from the app:
 * - product: follow Jarvis's proposal when it agrees with the Gatekeeper (APPROVE only with PASS and a minimum
 *   score; a daily cap keeps the portfolio small); REJECT and HOLD are always followed. Since 2026.12.1 an approval also
 *   needs today's Top 5 screening (F17): the product must clear every gate of the Analista Top 5 (stress, cushions,
 *   competition, blocking alerts, real-launch bias); one that fails a gate goes to «más datos» with the gate named;
 * - policy change: accept a calibration only if, in its own back-test AND out of sample (2026.12.2: k-fold, every
 *   launch scored by a policy calibrated without it), it does not lose winners, does not let more losers through and
 *   does not worsen the AUC, and the folds reproduce it (stable); otherwise reject it;
 * - swarm opportunity: open the niche for the 12-point validation when Jarvis says VALIDATE above a minimum score;
 * - launch result: confirm the sales reading with the TACoS read from Amazon Ads or TikTok Ads (no TACoS read → it waits for data).
 *
 * Never delegated (the system cannot do it): paying a supplier, publishing a listing, putting keys on the server.
 * Jarvis still only proposes: the delegated CEO is this rule set, not the LLM.
 *
 * Pure: facts in, decisions out; same facts, same decisions.
 */

export const DELEGATION_POLICY = {
  version: "evolvix-delegation-2026.12.3", // .3: the heads' table (hourly) can stop an approval
  decidedBy: "CEO delegado (piloto automático)",
  product: {
    /** APPROVE needs the Gatekeeper's PASS and at least this score (PASS starts at 70: a margin over the line). */
    approveMinScore: 72,
    /** New products approved per local day at most: each approval is a future purchase. */
    maxApprovalsPerDay: 2,
    /** APPROVE also needs today's Top 5 screening: every gate of the Analista Top 5 cleared (not only the 5 shown). */
    requireTopPicksGates: true,
    /** .3 · the heads' table (every hour) must not say NO about it: a veto of product, legal or risk, or three heads against. */
    respectHeadsTable: true,
  },
  opportunity: {
    /** Jarvis VALIDATE with a screening score (0-1) at least this. */
    minScore: 0.6,
    maxPerCycle: 3,
  },
  calibration: {
    /** Accept only when the proposed back-test keeps every one of these (tolerance for the AUC). */
    aucTolerance: 0.005,
    /** Also out of sample (k-fold); a calibration without that check (older runs) is rejected: it is recalibrated. */
    requireOutOfSample: true,
  },
} as const;
import type { PolicyWiden } from "./autopilot.js";
export type DelegationPolicy = PolicyWiden<typeof DELEGATION_POLICY>;

export interface DelegationFacts {
  /** Jarvis proposals on undecided evaluations, with the Gatekeeper's verdict of that evaluation. */
  proposals: Array<{ productId: string; name: string; evaluationId: string; jarvisRunId: string | null; type: "APPROVE" | "REJECT" | "HOLD"; verdict: string | null; score: number; rationale: string }>;
  /** Products the delegated CEO or the CEO approved today (local date): the daily cap. */
  approvedToday: number;
  /** Today's Top 5 screening (F17): product id → first gate failed (null = clears every gate). null = not run yet today. */
  topPicks: null | { date: string; screened: Record<string, string | null> };
  /** The heads' latest round (product id → the table's vote and its reason); absent = no round yet (it does not hold anything). */
  heads?: Record<string, { vote: "SI" | "NO" | "DUDA"; reason: string }>;
  opportunities: Array<{ missionId: string; key: string; name: string; score: number }>;
  calibration: null | {
    id: string; version: string | null;
    base: { scoreAuc: number | null; winnersCaught: number | null; losersPassed: number };
    proposed: { scoreAuc: number | null; winnersCaught: number | null; losersPassed: number };
    /** k-fold check of the calibration engine (null when the run predates it). */
    outOfSample?: null | {
      folds: number; foldsWithProposal: number; stable: boolean;
      base: { scoreAuc: number | null; winnersCaught: number | null; losersPassed: number };
      proposed: { scoreAuc: number | null; winnersCaught: number | null; losersPassed: number };
    };
  };
  readings: Array<{ readingId: string; product: string; marketplace: string; suggestedTacos: number | null }>;
}

export type DelegatedDecision =
  | { kind: "PRODUCT"; productId: string; evaluationId: string; jarvisRunId: string | null; name: string; type: "APPROVE" | "REJECT" | "HOLD"; rationale: string }
  | { kind: "POLICY"; runId: string; decision: "ACCEPT" | "REJECT"; rationale: string }
  | { kind: "OPPORTUNITY"; missionId: string; key: string; name: string; rationale: string }
  | { kind: "RESULT"; readingId: string; name: string; tacos: number; rationale: string };

export interface DelegationPlan {
  policyVersion: string;
  decisions: DelegatedDecision[];
  /** What was left undecided and why (shown in Configuración). */
  deferred: string[];
}

const pct = (x: number) => `${(x * 100).toFixed(1)} %`;

export function planDelegatedDecisions(f: DelegationFacts, policy: DelegationPolicy = DELEGATION_POLICY): DelegationPlan {
  const decisions: DelegatedDecision[] = [];
  const deferred: string[] = [];

  // 1 · Products: strongest first, so the daily cap keeps the best ones
  let approvals = f.approvedToday;
  const products = [...f.proposals].sort((a, b) => b.score - a.score || a.evaluationId.localeCompare(b.evaluationId));
  for (const p of products) {
    const base = { kind: "PRODUCT" as const, productId: p.productId, evaluationId: p.evaluationId, jarvisRunId: p.jarvisRunId, name: p.name };
    if (p.type === "REJECT") { decisions.push({ ...base, type: "REJECT", rationale: `Jarvis propone descartar (Gatekeeper ${p.verdict ?? "—"} ${p.score.toFixed(1)}/100). ${p.rationale}`.trim() }); continue; }
    if (p.type === "HOLD") { decisions.push({ ...base, type: "HOLD", rationale: `Jarvis pide más datos (Gatekeeper ${p.verdict ?? "—"} ${p.score.toFixed(1)}/100). ${p.rationale}`.trim() }); continue; }
    // APPROVE: only with the Gatekeeper's PASS and a margin over the line
    if (p.verdict !== "PASS" || p.score < policy.product.approveMinScore) {
      decisions.push({ ...base, type: "HOLD", rationale: `Jarvis propone aprobar, pero el Gatekeeper da ${p.verdict ?? "—"} ${p.score.toFixed(1)}/100 (hace falta PASS ≥ ${policy.product.approveMinScore}): más datos antes de comprometer compras.` });
      continue;
    }
    if (policy.product.requireTopPicksGates) {
      if (!f.topPicks) { deferred.push(`${p.name}: aprobación en espera del filtro del Top 5 de hoy (se calcula en el primer ciclo desde las 06:00).`); continue; }
      if (!(p.productId in f.topPicks.screened)) { deferred.push(`${p.name}: no estaba en el filtro del Top 5 del ${f.topPicks.date}; se decide tras el siguiente.`); continue; }
      const gate = f.topPicks.screened[p.productId];
      if (gate) {
        decisions.push({ ...base, type: "HOLD", rationale: `Gatekeeper PASS ${p.score.toFixed(1)}/100 y Jarvis propone aprobar, pero no supera el filtro del Top 5 (${gate}): solo se compromete dinero en lo que aguanta estrés, colchón y competencia.` });
        continue;
      }
    }
    const table = policy.product.respectHeadsTable ? f.heads?.[p.productId] : undefined;
    if (table?.vote === "NO") {
      decisions.push({ ...base, type: "HOLD", rationale: `Gatekeeper PASS ${p.score.toFixed(1)}/100 y Jarvis propone aprobar, pero la mesa de responsables dice no: ${table.reason}` });
      continue;
    }
    if (approvals >= policy.product.maxApprovalsPerDay) { deferred.push(`${p.name}: aprobación aplazada a mañana (máximo ${policy.product.maxApprovalsPerDay} productos nuevos al día).`); continue; }
    approvals++;
    const screened = policy.product.requireTopPicksGates ? " Supera todos los filtros del Top 5 (estrés, colchón, competencia y alertas)." : "";
    decisions.push({ ...base, type: "APPROVE", rationale: `Gatekeeper PASS ${p.score.toFixed(1)}/100 y Jarvis propone aprobar con el equipo de acuerdo.${screened} ${p.rationale}`.trim() });
  }

  // 2 · Policy change: accept only a calibration that is not worse anywhere, in its own back-test and out of sample
  const c = f.calibration;
  if (c) {
    const tol = policy.calibration.aucTolerance;
    type S = { scoreAuc: number | null; winnersCaught: number | null; losersPassed: number };
    const worse = (b: S, p: S) => {
      const r: string[] = [];
      if (b.scoreAuc !== null && (p.scoreAuc === null || p.scoreAuc < b.scoreAuc - tol)) r.push(`la AUC baja (${b.scoreAuc.toFixed(3)} → ${p.scoreAuc?.toFixed(3) ?? "—"})`);
      if ((p.winnersCaught ?? 0) < (b.winnersCaught ?? 0)) r.push(`pierde ganadores (${pct(b.winnersCaught ?? 0)} → ${pct(p.winnersCaught ?? 0)})`);
      if (p.losersPassed > b.losersPassed) r.push(`deja pasar más perdedores (${b.losersPassed} → ${p.losersPassed})`);
      return r;
    };
    const reasons = worse(c.base, c.proposed).map((x) => `en su prueba ${x}`);
    const o = c.outOfSample ?? null;
    if (policy.calibration.requireOutOfSample) {
      if (!o) reasons.push("no tiene prueba fuera de muestra (calibración anterior a la validación cruzada; se recalibrará con los próximos resultados)");
      else {
        if (!o.stable) reasons.push(`no es estable: solo ${o.foldsWithProposal} de ${o.folds} particiones proponen un cambio sin ver sus lanzamientos`);
        reasons.push(...worse(o.base, o.proposed).map((x) => `fuera de muestra ${x}`));
      }
    }
    const oos = o ? ` y fuera de muestra (${o.folds} particiones, AUC ${o.base.scoreAuc?.toFixed(3) ?? "—"} → ${o.proposed.scoreAuc?.toFixed(3) ?? "—"})` : "";
    decisions.push(reasons.length
      ? { kind: "POLICY", runId: c.id, decision: "REJECT", rationale: `Rechazada: ${reasons.join("; ")}.` }
      : { kind: "POLICY", runId: c.id, decision: "ACCEPT", rationale: `Aceptada ${c.version ?? ""}: en su prueba${oos} no pierde ganadores, no deja pasar más perdedores y la AUC no empeora.`.replace("  ", " ") });
  }

  // 3 · Swarm opportunities: open the niche for the 12-point validation
  const opps = f.opportunities.filter((o) => o.score >= policy.opportunity.minScore).sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
  for (const o of opps.slice(0, policy.opportunity.maxPerCycle)) {
    decisions.push({ kind: "OPPORTUNITY", missionId: o.missionId, key: o.key, name: o.name, rationale: `Jarvis propone validarla y su cribado es ${Math.round(o.score * 100)}/100: se abre el nicho para la validación de 12 puntos.` });
  }
  if (opps.length > policy.opportunity.maxPerCycle) deferred.push(`${opps.length - policy.opportunity.maxPerCycle} oportunidad(es) más para el siguiente ciclo.`);
  for (const o of f.opportunities.filter((x) => x.score < policy.opportunity.minScore)) deferred.push(`${o.name}: cribado ${Math.round(o.score * 100)}/100, por debajo de ${Math.round(policy.opportunity.minScore * 100)}: no se abre nicho.`);

  // 4 · Launch results: confirm with the TACoS read from Amazon Ads or TikTok Ads (mejora 7)
  for (const r of f.readings) {
    if (r.suggestedTacos === null) { deferred.push(`${r.product} (${r.marketplace}): falta el TACoS (sin publicidad leída por API): se necesita el gasto en anuncios.`); continue; }
    decisions.push({ kind: "RESULT", readingId: r.readingId, name: `${r.product} (${r.marketplace})`, tacos: r.suggestedTacos, rationale: `Confirmado con el TACoS leído por API (${r.marketplace.startsWith("TIKTOK") ? "TikTok Ads" : "Amazon Ads"}: ${pct(r.suggestedTacos)}).` });
  }

  return { policyVersion: policy.version, decisions, deferred };
}
