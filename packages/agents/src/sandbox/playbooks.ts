import { MARKETPLACE_PROFILES, type CandidateInput } from "@evolvix/gatekeeper";
import type { AgentContext } from "../context.js";
import { AGENT_POLICY } from "../policy.js";
import type { AgentReport, DepartmentAgent, Finding } from "../protocol.js";
import type {
  affiliatesTool, cashFlowTool, complianceTool, fxStressTool, gatekeeperTool, keywordsTool, listingLintTool, ppcTool,
  priceSensitivityTool, reviewsTool, supplierQuotesTool, unitEconomicsTool,
} from "../tools/index.js";
import { tokens } from "../text.js";

/**
 * SANDBOX "brains": a fixed, auditable sequence of tool calls per agent and a report composed
 * only from the tool outputs. Same input → same calls → same report. They exercise the exact
 * runtime, tools and validation a LIVE model uses; only the reasoning is scripted.
 */
type Out<T extends { run: (...a: never[]) => unknown }> = ReturnType<T["run"]>;
export interface ToolOutputs {
  run_gatekeeper: Out<typeof gatekeeperTool>;
  calculate_unit_economics: Out<typeof unitEconomicsTool>;
  price_sensitivity: Out<typeof priceSensitivityTool>;
  fx_stress_test: Out<typeof fxStressTool>;
  batch_cash_flow: Out<typeof cashFlowTool>;
  compare_supplier_quotes: Out<typeof supplierQuotesTool>;
  plan_tiktok_affiliates: Out<typeof affiliatesTool>;
  analyze_reviews: Out<typeof reviewsTool>;
  find_keywords: Out<typeof keywordsTool>;
  lint_listing: Out<typeof listingLintTool>;
  compliance_check: Out<typeof complianceTool>;
  plan_ppc_launch: Out<typeof ppcTool>;
  consult_agent: { agent: DepartmentAgent; runId: string; summary: string; recommendation: AgentReport["recommendation"]; confidence: number; metrics: Record<string, number> };
}
type ToolName = keyof ToolOutputs;

export interface PlayState {
  ctx: AgentContext;
  canConsult: boolean;
  calls: Array<{ id: string; name: string; ok: boolean }>;
  /** Successful outputs per tool, in call order. */
  outputs: Partial<{ [K in ToolName]: Array<{ id: string; output: ToolOutputs[K] }> }>;
}

/** A playbook cannot produce an evidence-backed report with the available data. */
export class SandboxCannotReport extends Error {}

export interface Call { name: string; input: Record<string, unknown>; note: string }
type Step = (s: PlayState) => Call | null;
export interface Playbook { steps: Step[]; compose(s: PlayState): AgentReport }

export function last<K extends ToolName>(s: PlayState, name: K): { id: string; output: ToolOutputs[K] } | undefined {
  const xs = s.outputs[name];
  return xs?.[xs.length - 1];
}
const first = <K extends ToolName>(s: PlayState, name: K) => s.outputs[name]?.[0];
const ids = (s: PlayState, ...names: ToolName[]) => names.flatMap((n) => s.outputs[n]?.map((x) => x.id) ?? []);

const pct = (x: number, d = 1) => `${(x * 100).toFixed(d).replace(".", ",")} %`;
const money = (x: number, cur: string) => {
  const v = Math.abs(x).toLocaleString(cur === "EUR" ? "es-ES" : "en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" });
  const sign = x < 0 ? "-" : "";
  return cur === "USD" ? `${sign}$${v}` : cur === "GBP" ? `${sign}£${v}` : `${sign}${v} ${cur === "EUR" ? "€" : cur}`;
};
const cand = (s: PlayState): CandidateInput => {
  if (!s.ctx.candidate) throw new Error("sandbox playbook requires a candidate");
  return s.ctx.candidate;
};
const price = (c: CandidateInput) => c.markets.find((m) => m.marketplace === c.primaryMarketplace)!.sellingPrice;
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(x * 100) / 100));

function finding(title: string, detail: string, severity: Finding["severity"], evidence: string[]): Finding | null {
  return evidence.length ? { title, detail, severity, evidence } : null;
}
const compact = <T>(xs: Array<T | null | undefined | false>): T[] => xs.filter((x): x is T => Boolean(x));

const REGULATED = ["foodContact", "isElectrical", "isChildrenProduct", "isToy", "isCosmetic", "isDietarySupplement", "isMedicalDevice", "containsBattery", "containsChemicals", "aerosol"] as const;

// ─── HUNTER ──────────────────────────────────────────────────────────────────
const hunter: Playbook = {
  steps: [
    (s) => (s.ctx.reviews?.length ? { name: "analyze_reviews", input: {}, note: "Empiezo por el review mining de la competencia." } : null),
    () => ({ name: "run_gatekeeper", input: {}, note: "Evalúo el candidato con el 12-Point Gatekeeper (escenario base)." }),
    (s) => (s.ctx.reviews?.length ? { name: "run_gatekeeper", input: { useReviewAnalysis: true }, note: "Reevalúo usando los defectos reales del review mining." } : null),
    (s) => (s.ctx.keywords?.length ? { name: "find_keywords", input: { limit: 15 }, note: "Contrasto la demanda de búsqueda (Cerebro + Magnet)." } : null),
    (s) => {
      const gk = last(s, "run_gatekeeper")?.output;
      if (!gk || !gk.knockouts.some((k) => k.metric === "M03_UNIT_ECONOMICS")) return null;
      const p = price(cand(s));
      return { name: "price_sensitivity", input: { minPrice: +(p * 0.8).toFixed(2), maxPrice: +(p * 1.4).toFixed(2), steps: 7 }, note: "Hay knockout económico: busco el precio que lo elimina." };
    },
    (s) => {
      const c = cand(s);
      const regulated = REGULATED.filter((a) => c.product.attributes[a]);
      const safety = last(s, "analyze_reviews")?.output.safetyMentions ?? 0;
      if (!s.canConsult || (regulated.length === 0 && safety === 0)) return null;
      return {
        name: "consult_agent",
        input: { agent: "COMPLIANCE", question: `¿Hay requisitos regulatorios o riesgos legales que bloqueen o condicionen el lanzamiento de «${c.product.name}» (atributos: ${regulated.join(", ") || "ninguno"}; menciones de seguridad en reseñas: ${safety})?` },
        note: "El producto tiene atributos regulados: consulto a Compliance.",
      };
    },
  ],
  compose(s) {
    const c = cand(s);
    const base = first(s, "run_gatekeeper")!;
    const final = last(s, "run_gatekeeper")!;
    const rv = last(s, "analyze_reviews");
    const kw = last(s, "find_keywords");
    const ps = last(s, "price_sensitivity");
    const comp = last(s, "consult_agent");
    const g = final.output;
    const weak = [...g.metrics].filter((m) => m.score < 0.5).sort((a, b) => a.score - b.score).slice(0, 3);
    const strong = [...g.metrics].sort((a, b) => b.points - a.points).slice(0, 3);
    let recommendation: AgentReport["recommendation"] = g.verdict === "PASS" ? "GO" : g.verdict === "REVIEW" ? "REVIEW" : "NO_GO";
    if (comp?.output.recommendation === "NO_GO") recommendation = "NO_GO";
    else if (comp?.output.recommendation === "REVIEW" && recommendation === "GO") recommendation = "REVIEW";
    const incomplete = g.metrics.filter((m) => !m.dataComplete).length;
    const confidence = clamp(0.92 - (rv ? 0 : 0.12) - (kw ? 0 : 0.1) - incomplete * 0.05, 0.3, 0.95);

    const findings = compact([
      finding(`Gatekeeper ${g.totalScore}/100 → ${g.verdict}`,
        `${g.verdictReasons.join(" ")} Puntos fuertes: ${strong.map((m) => `${m.label} (${m.points}/${m.weight})`).join(", ")}.` +
        (rv && base.id !== final.id ? ` Con el review mining la nota pasa de ${base.output.totalScore} a ${g.totalScore}.` : ""),
        g.verdict === "PASS" ? "INFO" : g.verdict === "REVIEW" ? "WARN" : "CRITICAL", ids(s, "run_gatekeeper")),
      ...g.knockouts.map((k) => finding(`Knockout ${k.metric}: ${k.code}`, k.message, "CRITICAL", [final.id])),
      weak.length ? finding("Métricas débiles", weak.map((m) => `${m.label}: ${m.explanation}`).join(" · "), "WARN", [final.id]) : null,
      rv && finding(`Review mining: ${pct(rv.output.negativeShare, 0)} de reseñas negativas`,
        `${rv.output.negativeReviews} de ${rv.output.totalReviews} reseñas ≤ 3★. Principales defectos: ` +
        rv.output.clusters.slice(0, 3).map((x) => `${x.label} (${pct(x.shareOfNegativeReviews, 0)} de negativas${x.solvable ? ", solucionable" : ""})`).join("; ") +
        ". Son el ángulo de diferenciación si el proveedor los resuelve.", rv.output.safetyMentions > 0 ? "WARN" : "INFO", [rv.id]),
      kw && finding("Demanda de búsqueda", `Top 10 keywords suman ${kw.output.totalSearchVolumeTop10.toLocaleString("es-ES")} búsquedas/mes; la principal es «${kw.output.tiers.title[0]}». ` +
        `El vendedor típico top-10 vende ${c.signals.monthlyUnits} uds/mes.`, "INFO", [kw.id]),
      ps && finding("Precio que elimina el knockout económico",
        ps.output.minPriceForKnockouts === null ? "Ningún precio dentro del rango analizado supera los knockouts de margen y ROI." :
          `Con el coste actual hace falta un precio ≥ ${ps.output.minPriceForKnockouts} (actual ${ps.output.currentPrice}).`, "WARN", [ps.id]),
      comp && finding(`Compliance: ${comp.output.recommendation}`, comp.output.summary, comp.output.recommendation === "NO_GO" ? "CRITICAL" : comp.output.recommendation === "REVIEW" ? "WARN" : "INFO", [comp.id]),
    ]);
    const actions: AgentReport["actions"] = recommendation === "NO_GO"
      ? [{ owner: "CEO", action: `Descartar «${c.product.name}» o redefinir el producto para eliminar: ${g.knockouts.map((k) => k.code).join(", ") || "los bloqueos señalados"}.`, priority: "P1" }]
      : compact<AgentReport["actions"][number]>([
          { owner: "SOURCING", action: "Pedir muestras y cotizaciones que resuelvan los defectos principales del review mining.", priority: "P1" },
          rv ? { owner: "LISTING", action: "Construir el listing alrededor de los defectos solucionables detectados.", priority: "P2" } : null,
          { owner: "CFO", action: "Validar caja del primer lote y exposición a divisa.", priority: "P2" },
          { owner: "CEO", action: recommendation === "GO" ? "Aprobar el paso a sourcing." : "Decidir si se aceptan los riesgos marcados como WARN.", priority: "P1" },
        ]);
    return {
      summary: `${c.product.name}: ${g.totalScore}/100 en el Gatekeeper (${g.verdict}). ` +
        (recommendation === "GO" ? "Candidato sólido: recomiendo avanzar." : recommendation === "REVIEW" ? "Avanzar solo con las condiciones indicadas." : "No recomiendo invertir en su forma actual."),
      recommendation, confidence, findings, actions,
      metrics: compact([
        ["gatekeeperScore", g.totalScore] as const,
        rv && base.id !== final.id ? (["gatekeeperScoreBase", base.output.totalScore] as const) : null,
        rv ? (["negativeReviewShare", rv.output.negativeShare] as const) : null,
        kw ? (["top10SearchVolume", kw.output.totalSearchVolumeTop10] as const) : null,
        ps && ps.output.minPriceForKnockouts !== null ? (["minPriceForKnockouts", ps.output.minPriceForKnockouts] as const) : null,
      ]).reduce<Record<string, number>>((acc, [k, v]) => ({ ...acc, [k]: v }), {}),
      artifacts: [],
    };
  },
};

// ─── SOURCING ────────────────────────────────────────────────────────────────
const sourcing: Playbook = {
  steps: [
    (s) => (s.ctx.quotes?.length ? { name: "compare_supplier_quotes", input: {}, note: "Comparo las cotizaciones por landed cost, ROI y lead time." } : null),
    (s) => {
      const best = last(s, "compare_supplier_quotes")?.output.ranking[0];
      const c = cand(s);
      const input = best && best.incoterm === c.sourcing.incoterm ? { unitCost: best.unitCost } : {};
      return { name: "calculate_unit_economics", input, note: "Reviso el P&L con el proveedor mejor posicionado." };
    },
    (s) => {
      const best = last(s, "compare_supplier_quotes")?.output.ranking[0];
      const c = cand(s);
      return { name: "batch_cash_flow", input: { units: Math.max(best?.moq ?? 0, c.sourcing.unitsPerShipment) }, note: "Dimensiono la caja del primer lote." };
    },
  ],
  compose(s) {
    const c = cand(s);
    const q = last(s, "compare_supplier_quotes");
    const ue = last(s, "calculate_unit_economics")!;
    const cf = last(s, "batch_cash_flow")!;
    const u = ue.output;
    const best = q?.output.ranking[0];
    const l = u.landed;
    const logistics = l.freight + l.insurance + l.fixedShipmentCosts;
    const customs = l.duty + l.additionalTariff + l.mpf + l.hmf;
    const recommendation: AgentReport["recommendation"] = !u.passesMarginKnockout || !u.passesRoiKnockout ? "NO_GO"
      : best && best.warnings.length ? "REVIEW" : "GO";
    const findings = compact([
      q && best && finding(`Mejor proveedor: ${best.supplier}`,
        q.output.ranking.map((r) => `#${r.rank} ${r.supplier} (${r.incoterm} $${r.unitCost}, MOQ ${r.moq}): landed ${money(r.landedCost, q.output.currency)}, ROI ${pct(r.roi, 0)}, lead time ${r.leadTimeDays} d`).join(" · ") +
        ` · más rápido: ${q.output.fastest}`, best.passesKnockouts ? "INFO" : "CRITICAL", [q.id]),
      q && best && best.warnings.length ? finding("Condiciones del proveedor elegido", best.warnings.join(" "), "WARN", [q.id]) : null,
      finding("Estructura del landed cost", `Landed ${money(l.total, u.currency)}/ud: producto ${money(l.goods, u.currency)}, logística ${money(logistics, u.currency)}, ` +
        `aranceles y tasas ${money(customs, u.currency)} (valor en aduana ${money(l.customsValue, u.currency)}), preparación+inbound ${money(l.prep + l.inbound, u.currency)}. ` +
        `Margen ${pct(u.netMargin)}, ROI ${pct(u.roi, 0)}.`, u.passesMarginKnockout && u.passesRoiKnockout ? "INFO" : "CRITICAL", [ue.id]),
      finding("Caja del primer lote", `${cf.output.units} uds: necesidad máxima de caja ${money(cf.output.peakCashNeed, cf.output.currency)} (día ${cf.output.peakDay}), ` +
        `recuperación de la inversión el día ${cf.output.cashBreakEvenDay ?? "—"}; venta del lote en ${cf.output.timeline.sellThroughDays} d.`, "INFO", [cf.id]),
    ]);
    const supplier = best?.supplier ?? "proveedor actual";
    const rfq = [
      `RFQ — ${c.product.name}`,
      `Proveedor: ${supplier} · Incoterm objetivo: ${best?.incoterm ?? c.sourcing.incoterm} · Cantidad: ${cf.output.units} uds (MOQ ${best?.moq ?? c.sourcing.moq})`,
      `Especificación: ${c.product.dimensions.lengthCm}×${c.product.dimensions.widthCm}×${c.product.dimensions.heightCm} cm embalado, ${c.product.dimensions.weightKg} kg; categoría ${c.product.category}.`,
      `Certificados exigidos: ${c.product.attributes.foodContact ? "FDA 21 CFR (contacto alimentario), LFGB / Reglamento (CE) 1935/2004" : "según plan de Compliance"}.`,
      "Calidad: muestra de preproducción aprobada, inspección previa al embarque AQL 2.5 (mayores) / 4.0 (menores).",
      "Embalaje: caja individual apta para FBA (prueba de caída), etiqueta FNSKU, cartones ≤ 23 kg.",
      `Plazo: fabricación ≤ ${c.sourcing.manufacturingDays} d; lead time total objetivo ≤ ${best?.leadTimeDays ?? c.sourcing.manufacturingDays} d hasta el almacén.`,
      `Pago: ${Math.round(AGENT_POLICY.cashFlow.depositShare * 100)} % depósito / ${100 - Math.round(AGENT_POLICY.cashFlow.depositShare * 100)} % contra copia de BL.`,
    ].join("\n");
    return {
      summary: `Landed cost ${money(l.total, u.currency)}/ud con ${supplier}; margen ${pct(u.netMargin)} y ROI ${pct(u.roi, 0)}. Necesidad máxima de caja del lote: ${money(cf.output.peakCashNeed, cf.output.currency)}.`,
      recommendation, confidence: clamp(q ? 0.85 : 0.65, 0.3, 0.95), findings,
      actions: compact<AgentReport["actions"][number]>([
        { owner: "SOURCING", action: `Enviar el RFQ a ${supplier} y pedir 3 muestras de preproducción.`, priority: "P1" },
        { owner: "COMPLIANCE", action: "Validar los informes de ensayo del proveedor antes de pagar el depósito.", priority: "P1" },
        { owner: "CFO", action: `Reservar ${money(cf.output.peakCashNeed, cf.output.currency)} de caja para el lote.`, priority: "P2" },
      ]),
      metrics: {
        landedCost: l.total, netMargin: u.netMargin, roi: u.roi, peakCashNeed: cf.output.peakCashNeed,
        ...(best ? { bestQuoteLeadTimeDays: best.leadTimeDays } : {}),
      },
      artifacts: [{ kind: "RFQ", title: `RFQ ${supplier}`, body: rfq }],
    };
  },
};

// ─── COMPLIANCE ──────────────────────────────────────────────────────────────
const compliance: Playbook = {
  steps: [
    () => ({ name: "compliance_check", input: {}, note: "Screening regulatorio por región y señales legales." }),
    (s) => (s.ctx.reviews?.length ? { name: "analyze_reviews", input: {}, note: "Busco quejas de seguridad en las reseñas." } : null),
  ],
  compose(s) {
    const cc = last(s, "compliance_check")!;
    const rv = last(s, "analyze_reviews");
    const o = cc.output;
    const legalBlock = o.legal.patentRisk === "HIGH" || o.legal.trademarkConflict;
    const safety = rv?.output.clusters.find((x) => x.safety);
    const recommendation: AgentReport["recommendation"] = o.blocking.length || legalBlock ? "NO_GO" : o.pending.length || safety ? "REVIEW" : "GO";
    const byRegion = o.regions.map((r) => ({ region: r, reqs: o.requirements.filter((x) => x.region === r) }));
    const findings = compact([
      ...byRegion.map(({ region, reqs }) => finding(`${region}: ${reqs.length} requisito(s)`,
        reqs.length ? reqs.map((r) => `${r.title} [${r.authority}] — ${r.status}`).join(" · ") : "Sin requisitos específicos por atributos (aplican las obligaciones generales de seguridad de producto).",
        reqs.some((r) => r.status === "NOT_FEASIBLE") ? "CRITICAL" : reqs.length ? "WARN" : "INFO", [cc.id])),
      finding("Propiedad intelectual y categoría", `Riesgo de patente ${o.legal.patentRisk}; conflicto de marca: ${o.legal.trademarkConflict ? "sí" : "no"}; categoría restringida: ${o.legal.gatedCategory ? "sí" : "no"}.`,
        legalBlock ? "CRITICAL" : o.legal.patentRisk === "MEDIUM" || o.legal.gatedCategory ? "WARN" : "INFO", [cc.id]),
      rv && finding(safety ? "Quejas de seguridad en la competencia" : "Sin quejas de seguridad",
        safety ? `${safety.mentions} reseña(s) negativas mencionan riesgos (${safety.quotes.join(" / ")}). Requiere ensayo específico y advertencias.` : `Ninguna de las ${rv.output.negativeReviews} reseñas negativas menciona quemaduras, toxicidad o daños personales.`,
        safety ? "WARN" : "INFO", [rv.id]),
    ]);
    const plan = [
      "Requisito | Región | Autoridad | Estado | Acción",
      ...o.requirements.map((r) => `${r.title} | ${r.region} | ${r.authority} | ${r.status} | ${r.status === "OBTAINED" ? "Archivar evidencia" : r.note}`),
      o.regions.includes("EU") ? "GPSR: operador económico responsable en la UE, trazabilidad y advertencias en idioma local | EU | Autoridades de vigilancia | Pendiente | Designar responsable UE" : null,
    ].filter(Boolean).join("\n");
    return {
      summary: recommendation === "NO_GO" ? "Hay un bloqueo legal o regulatorio: no lanzar sin resolverlo."
        : `${o.requirements.length} requisito(s) regulatorio(s) en ${o.regions.join(", ")}, todos factibles; ${o.pending.length} pendiente(s) de certificar antes del primer envío.`,
      recommendation, confidence: 0.8, findings,
      actions: compact<AgentReport["actions"][number]>([
        o.pending.length ? { owner: "SOURCING", action: `Exigir al proveedor los informes de ensayo: ${o.pending.join(", ")}.`, priority: "P1" } : null,
        o.regions.includes("EU") ? { owner: "COMPLIANCE", action: "Designar operador económico responsable en la UE (GPSR) antes de vender en Amazon UE.", priority: "P2" } : null,
        { owner: "LISTING", action: "No usar claims de seguridad absoluta, médicos ni antibacterianos en el listing.", priority: "P2" },
      ]),
      metrics: { requirements: o.requirements.length, blocking: o.blocking.length, pending: o.pending.length, ...(rv ? { safetyMentions: rv.output.safetyMentions } : {}) },
      artifacts: [{ kind: "COMPLIANCE_PLAN", title: "Plan de certificación", body: plan }],
    };
  },
};

// ─── LISTING ─────────────────────────────────────────────────────────────────
const BENEFITS: Record<string, string> = {
  LEAK: "LEAK-RESISTANT SEAL – silicone gasket lid designed for soups and sauces (verify with pre-production sample)",
  LID: "EASY-OPEN LIDS – secure clasps that open with one hand",
  DURABILITY: "THICK FOOD-GRADE SILICONE – reinforced folds built for daily use",
  SMELL: "ODOR-FREE SILICONE – post-cured to remove the rubber smell before packing",
  STAIN: "STAIN-RESISTANT FINISH – wipes clean after tomato sauce and curry",
  SIZE: "REAL CAPACITIES – sizes printed on each container, no surprises",
  COLLAPSE: "COLLAPSES FLAT IN ONE PUSH – pops back up without effort",
  DISHWASHER_HEAT: "HEAT-STABLE – microwave, freezer and top-rack dishwasher safe within the rated temperature range",
  MISSING_PARTS: "PROTECTIVE PACKAGING – every set checked before shipping",
};

export function draftListing(c: CandidateInput, kw: ToolOutputs["find_keywords"], rv?: ToolOutputs["analyze_reviews"]) {
  const max = 2;
  const count = new Map<string, number>();
  const stop = new Set(AGENT_POLICY.stopWords);
  const fits = (text: string) => tokens(text).every((t) => stop.has(t) || (count.get(t) ?? 0) < max);
  const add = (text: string) => tokens(text).forEach((t) => count.set(t, (count.get(t) ?? 0) + 1));
  const parts: string[] = [c.product.name];
  add(c.product.name);
  for (const k of [...kw.tiers.title, ...kw.tiers.bullets]) {
    const candidate = [...parts, k].join(", ");
    if (candidate.length > 180) break;
    if (fits(k) && tokens(k).some((t) => !count.has(t))) { parts.push(k); add(k); }
  }
  const title = parts.join(", ");
  const defectBullets = (rv?.clusters ?? []).filter((x) => x.solvable && BENEFITS[x.theme]).slice(0, 3).map((x) => BENEFITS[x.theme]!);
  const generic = [
    `SPACE-SAVING DESIGN – ideal as ${kw.tiers.bullets.slice(0, 3).join(", ")}`,
    c.product.attributes.foodContact ? "FOOD-CONTACT TESTED MATERIALS – test reports available on request" : "QUALITY CHECKED – inspected before shipping",
    `VERSATILE – meal prep, lunch boxes, travel and camping (${kw.tiers.bullets.slice(3, 5).join(", ")})`,
  ];
  const bullets = [...defectBullets, ...generic].slice(0, 5);
  return { title, bullets, backendTerms: kw.backendSearchTerms };
}

const listing: Playbook = {
  steps: [
    (s) => (s.ctx.keywords?.length ? { name: "find_keywords", input: { limit: 20 }, note: "Selecciono keywords para título, bullets y backend." } : null),
    (s) => (s.ctx.reviews?.length ? { name: "analyze_reviews", input: {}, note: "Convierto las quejas de la competencia en beneficios." } : null),
    (s) => {
      const kw = last(s, "find_keywords");
      if (!kw) return null;
      const c = cand(s);
      const d = draftListing(c, kw.output, last(s, "analyze_reviews")?.output);
      return { name: "lint_listing", input: { marketplace: c.primaryMarketplace, title: d.title, bullets: d.bullets, backendTerms: d.backendTerms }, note: "Valido el borrador contra reglas y claims." };
    },
  ],
  compose(s) {
    const c = cand(s);
    const kw = last(s, "find_keywords");
    const rv = last(s, "analyze_reviews");
    const lint = last(s, "lint_listing");
    if (!kw || !lint) throw new SandboxCannotReport("Sin keywords de Cerebro/Magnet no puedo construir un listing basado en datos: sube esos exports en el nicho.");
    const d = draftListing(c, kw.output, rv?.output);
    const hook = rv?.output.clusters[0];
    const script = [
      `0–3 s (gancho): ${hook ? `"Tired of containers that ${hook.theme === "LEAK" ? "leak in your bag" : "break after a month"}?" — show the problem.` : `"Your kitchen drawer, but 4× emptier." — show the clutter.`}`,
      "3–10 s (demo): collapse and pop up the containers in one push; stack the set.",
      `10–20 s (prueba): ${hook ? `fill with soup, close, turn upside down — answer the #1 complaint (${hook.label}).` : "fill, close and pack into a lunch bag."}`,
      "20–30 s (CTA): \"Tap the orange cart — 4-pack ships from TikTok Shop.\"",
      "Formato: 9:16, subtítulos quemados, voz en off natural; variantes A/B del gancho para afiliados.",
    ].join("\n");
    const listingBody = [`TÍTULO: ${d.title}`, "", ...d.bullets.map((b, i) => `• Bullet ${i + 1}: ${b}`), "", `BACKEND (${kw.output.backendBytes} bytes): ${d.backendTerms}`].join("\n");
    const cov = lint.output.stats.keywordCoverage;
    return {
      summary: `Borrador de listing para ${MARKETPLACE_PROFILES[c.primaryMarketplace].channel} ${lint.output.ok ? "sin errores de política" : "con errores a corregir"}; cobertura de keywords top ${cov === null ? "—" : pct(cov, 0)}.`,
      recommendation: lint.output.ok ? "GO" : "REVIEW", confidence: clamp(rv ? 0.8 : 0.7, 0.3, 0.95),
      findings: compact([
        finding("Keywords del título", `${kw.output.tiers.title.join(" · ")} (oportunidad = volumen / log10(competidores + 10)). Backend: ${kw.output.backendBytes}/${kw.output.backendMaxBytes ?? "∞"} bytes.`, "INFO", [kw.id]),
        rv && finding("Beneficios derivados de las quejas", rv.output.clusters.filter((x) => x.solvable).slice(0, 3).map((x) => `${x.label} → bullet dedicado`).join("; ") + ". Requieren confirmación con la muestra del proveedor.", "WARN", [rv.id]),
        finding(lint.output.ok ? "Listing conforme" : "Errores de política", [...lint.output.errors, ...lint.output.warnings].join(" ") || "Sin errores ni avisos.", lint.output.ok ? (lint.output.warnings.length ? "WARN" : "INFO") : "CRITICAL", [lint.id]),
      ]),
      actions: [
        { owner: "SOURCING", action: "Confirmar con la muestra que el producto cumple cada beneficio del listing.", priority: "P1" },
        { owner: "COMPLIANCE", action: "Revisar el claim de materiales aptos para alimentos con los informes de ensayo.", priority: "P2" },
        { owner: "MEDIA_BUYER", action: "Usar las keywords de título como campañas exact del lanzamiento.", priority: "P2" },
      ],
      metrics: { titleChars: lint.output.stats.titleChars, ...(cov === null ? {} : { keywordCoverage: cov }), backendBytes: kw.output.backendBytes },
      artifacts: [
        { kind: "LISTING_DRAFT", title: `Listing ${c.primaryMarketplace}`, body: listingBody },
        { kind: "TIKTOK_SCRIPT", title: "Guion TikTok 30 s", body: script },
      ],
    };
  },
};

// ─── MEDIA BUYER ─────────────────────────────────────────────────────────────
const mediaBuyer: Playbook = {
  steps: [
    () => ({ name: "calculate_unit_economics", input: {}, note: "Obtengo el ACOS de equilibrio del P&L." }),
    () => ({ name: "plan_ppc_launch", input: {}, note: "Diseño el lanzamiento Auto / Broad / Exact." }),
    (s) => {
      const tk = cand(s).markets.find((m) => MARKETPLACE_PROFILES[m.marketplace].channel === "TIKTOK");
      return { name: "plan_tiktok_affiliates", input: tk ? { marketplace: tk.marketplace } : {}, note: "Calculo el colchón para afiliados de TikTok." };
    },
  ],
  compose(s) {
    const ue = last(s, "calculate_unit_economics")!;
    const pp = last(s, "plan_ppc_launch")!;
    const af = last(s, "plan_tiktok_affiliates")!;
    const p = pp.output;
    const ok = p.expectedAcos <= p.breakEvenAcos && p.profitPerPpcOrder > 0;
    const plan = [
      `Precio ${money(p.price, p.currency)} · conversión ${pct(p.ppcConversionRate)} · ACOS equilibrio ${pct(p.breakEvenAcos)} · objetivo ${pct(p.targetAcos)} · puja máx. ${money(p.maxBidAtTarget, p.currency)}`,
      ...p.campaigns.map((cmp) => `${cmp.type} (${pct(cmp.share, 0)}, ${money(cmp.dailyBudget, p.currency)}/día): ` +
        ("defaultBid" in cmp ? `puja por defecto ${money(cmp.defaultBid as number, p.currency)}` : cmp.keywords.map((k) => `${k.keyword} @ ${money(k.bid, p.currency)}`).join(", "))),
      `Presupuesto: ${money(p.dailyBudget, p.currency)}/día × ${p.launchDays} d = ${money(p.launchBudget, p.currency)} · ${p.dailyOrdersTarget} pedidos/día objetivo`,
      "Optimización semanal: negativizar términos con 2× coste por pedido sin venta; +10 % puja en exact con ACOS < objetivo; mover términos ganadores de Auto/Broad a Exact.",
      `Parada: si a los 14 días el ACOS supera ${pct(p.breakEvenAcos)} con > 30 clics por keyword, pausar y revisar precio/listing.`,
    ].join("\n");
    return {
      summary: `Lanzamiento PPC de ${p.launchDays} días con ${money(p.launchBudget, p.currency)}: ACOS esperado ${pct(p.expectedAcos)} frente a equilibrio ${pct(p.breakEvenAcos)}. ` +
        (af.output.maxCommissionAtShare !== null ? `En TikTok se puede pagar hasta ${pct(af.output.maxCommissionAtShare, 1)} a afiliados manteniendo el margen mínimo.` : "TikTok no admite comisión de afiliado sin perder el margen mínimo."),
      recommendation: ok ? "GO" : "REVIEW", confidence: 0.75,
      findings: compact([
        finding("ACOS de equilibrio", `Beneficio antes de publicidad ${money(ue.output.netProfit, ue.output.currency)}/ud sobre ${money(ue.output.grossPrice, ue.output.currency)} → ACOS de equilibrio ${pct(ue.output.breakEvenAcos)}.`, "INFO", [ue.id]),
        finding("Plan de lanzamiento", `Coste por pedido ${money(p.costPerOrder, p.currency)}, beneficio por pedido PPC ${money(p.profitPerPpcOrder, p.currency)}. ${p.alerts.join(" ")}`.trim(), ok ? (p.alerts.length ? "WARN" : "INFO") : "CRITICAL", [pp.id]),
        finding("Afiliados TikTok", af.output.rows.map((r) => `${pct(r.commissionRate, 0)} → margen ${pct(r.netMargin)}`).join(" · ") +
          `. Máximo con ${pct(af.output.rows[0]?.affiliateOrderShare ?? 0, 0)} de pedidos vía afiliados: ${af.output.maxCommissionAtShare === null ? "—" : pct(af.output.maxCommissionAtShare, 1)}.`, "INFO", [af.id]),
      ]),
      actions: [
        { owner: "MEDIA_BUYER", action: "Lanzar las 3 campañas con los presupuestos del plan el día que el stock esté disponible.", priority: "P1" },
        { owner: "CFO", action: `Aprobar ${money(p.launchBudget, p.currency)} de presupuesto de lanzamiento.`, priority: "P1" },
      ],
      metrics: { breakEvenAcos: p.breakEvenAcos, expectedAcos: p.expectedAcos, launchBudget: p.launchBudget, dailyBudget: p.dailyBudget, ...(af.output.maxCommissionAtShare !== null ? { maxAffiliateCommission: af.output.maxCommissionAtShare } : {}) },
      artifacts: [{ kind: "PPC_PLAN", title: "Plan PPC de lanzamiento", body: plan }],
    };
  },
};

// ─── CFO ─────────────────────────────────────────────────────────────────────
const cfo: Playbook = {
  steps: [
    () => ({ name: "calculate_unit_economics", input: {}, note: "P&L por unidad en el marketplace principal." }),
    (s) => {
      const p = price(cand(s));
      return { name: "price_sensitivity", input: { minPrice: +(p * 0.7).toFixed(2), maxPrice: +(p * 1.3).toFixed(2), steps: 7 }, note: "Suelo de precio: equilibrio y knockouts." };
    },
    (s) => {
      const eu = cand(s).markets.find((m) => MARKETPLACE_PROFILES[m.marketplace].currency !== "USD");
      return eu ? { name: "fx_stress_test", input: { marketplace: eu.marketplace }, note: `Estrés de divisa en ${eu.marketplace}.` } : null;
    },
    () => ({ name: "batch_cash_flow", input: {}, note: "Caja del lote de inventario." }),
  ],
  compose(s) {
    const ue = last(s, "calculate_unit_economics")!;
    const ps = last(s, "price_sensitivity")!;
    const fx = last(s, "fx_stress_test");
    const cf = last(s, "batch_cash_flow")!;
    const u = ue.output;
    const fxBuffer = fx?.output.maxUsdAppreciationPct ?? null;
    const recommendation: AgentReport["recommendation"] = !u.passesMarginKnockout || !u.passesRoiKnockout ? "NO_GO"
      : (fxBuffer !== null && fxBuffer < 5) || u.fulfillmentFeeEstimated ? "REVIEW" : "GO";
    const body = [
      `Lote ${cf.output.units} uds · ventas ${cf.output.dailySalesUnits} uds/día · liquidación a ${cf.output.payoutLagDays} d`,
      ...cf.output.events.map((e) => `Día ${e.day}: ${e.concept} ${money(e.amount, cf.output.currency)}`),
      `Necesidad máxima de caja: ${money(cf.output.peakCashNeed, cf.output.currency)} (día ${cf.output.peakDay}) · recuperación: día ${cf.output.cashBreakEvenDay ?? "—"} · beneficio del lote ${money(cf.output.batchProfit, cf.output.currency)} (ROI ${pct(cf.output.batchRoi, 0)})`,
    ].join("\n");
    return {
      summary: `Margen neto ${pct(u.netMargin)} y ROI ${pct(u.roi, 0)} en ${u.marketplace}; precio mínimo que supera los knockouts ${ps.output.minPriceForKnockouts ?? "—"}. ` +
        `El lote necesita ${money(cf.output.peakCashNeed, cf.output.currency)} de caja y se recupera el día ${cf.output.cashBreakEvenDay ?? "—"}.`,
      recommendation, confidence: u.fulfillmentFeeEstimated ? 0.75 : 0.85,
      findings: compact([
        finding("Unit economics", `Ingreso neto ${money(u.netRevenue, u.currency)}, costes ${money(u.totalCosts, u.currency)} (landed ${money(u.landed.total, u.currency)}, comisión ${money(u.referralFee, u.currency)}, fulfilment ${money(u.fulfillmentFee, u.currency)}${u.fulfillmentFeeEstimated ? " estimado" : ""}), beneficio ${money(u.netProfit, u.currency)}. ` +
          (u.assumptions.length ? `Supuestos: ${u.assumptions.join("; ")}.` : ""), u.passesMarginKnockout && u.passesRoiKnockout ? (u.fulfillmentFeeEstimated ? "WARN" : "INFO") : "CRITICAL", [ue.id]),
        finding("Suelo de precio", `Equilibrio en ${ps.output.breakEvenPrice ?? "—"}; knockouts superados desde ${ps.output.minPriceForKnockouts ?? "—"} (precio actual ${ps.output.currentPrice}).`, "INFO", [ps.id]),
        fx && finding(`Exposición a divisa en ${fx.output.marketplace}`, fxBuffer === null ? "Sin exposición." :
          `El USD puede apreciarse un ${fxBuffer.toString().replace(".", ",")} % frente a ${fx.output.currency} antes de perder el margen mínimo (base ${pct(fx.output.baseNetMargin)}). ` +
          fx.output.rows.filter((r) => r.erodesBelowKnockout).map((r) => `Con +${r.usdShockPct} % el margen cae a ${pct(r.netMargin)}.`).join(" ").trim(),
          fxBuffer !== null && fxBuffer < 5 ? "CRITICAL" : fx.output.rows.some((r) => r.erodesBelowKnockout) ? "WARN" : "INFO", [fx.id]),
        finding("Caja del lote", `Pico de ${money(cf.output.peakCashNeed, cf.output.currency)} el día ${cf.output.peakDay}; recuperación el día ${cf.output.cashBreakEvenDay ?? "—"}; lote vendido en ${cf.output.timeline.sellThroughDays} d.`, "INFO", [cf.id]),
      ]),
      actions: compact<AgentReport["actions"][number]>([
        u.fulfillmentFeeEstimated ? { owner: "CFO", action: "Sustituir la tarifa FBA estimada por la real (SP-API getMyFeesEstimate) al crear el ASIN.", priority: "P2" } : null,
        fx && fxBuffer !== null && fxBuffer < 10 ? { owner: "CEO", action: `Valorar cobertura USD/${fx.output.currency} o subir el precio en ${fx.output.marketplace}.`, priority: "P2" } : null,
        // cash is only requested when the economics hold: a NO_GO never asks the CEO to fund the batch
        recommendation === "GO" ? { owner: "CEO", action: `Aprobar ${money(cf.output.peakCashNeed, cf.output.currency)} de caja para el primer lote.`, priority: "P1" }
          : recommendation === "REVIEW" ? { owner: "CEO", action: `Reservar ${money(cf.output.peakCashNeed, cf.output.currency)} de caja para el primer lote, condicionado a resolver los puntos marcados.`, priority: "P2" }
          : null,
      ]),
      metrics: {
        netMargin: u.netMargin, roi: u.roi, netProfit: u.netProfit, peakCashNeed: cf.output.peakCashNeed,
        ...(ps.output.minPriceForKnockouts !== null ? { minPriceForKnockouts: ps.output.minPriceForKnockouts } : {}),
        ...(fxBuffer !== null ? { maxUsdAppreciationPct: fxBuffer } : {}),
        ...(cf.output.cashBreakEvenDay !== null ? { cashBreakEvenDay: cf.output.cashBreakEvenDay } : {}),
      },
      artifacts: [{ kind: "CASHFLOW", title: "Flujo de caja del lote", body }],
    };
  },
};

export const PLAYBOOKS: Record<DepartmentAgent, Playbook> = {
  HUNTER: hunter, SOURCING: sourcing, COMPLIANCE: compliance, LISTING: listing, MEDIA_BUYER: mediaBuyer, CFO: cfo,
};
