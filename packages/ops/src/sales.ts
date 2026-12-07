import {
  CALIBRATION_POLICY, computeUnitEconomics, launchOutcomeSchema, MARKETPLACE_PROFILES,
  type CalibrationPolicy, type CandidateInput, type LaunchOutcome, type MarketplaceId,
} from "@evolvix/gatekeeper";
import { applyFeeQuotes, type LaunchSales, type SyncStepError } from "@evolvix/marketplaces";

/**
 * F11 · launch results without typing. A launched product × marketplace the CEO follows: the weekly job reads
 * what it really sold through the connectors and turns it into a draft launch result. Pure: no I/O, no clock.
 */
export interface LaunchTarget {
  trackingId: string;
  productId: string;
  productName: string;
  marketplace: MarketplaceId;
  /** Own ASIN / own TikTok product id. */
  externalId: string;
  launchedAt: string;
  listingId: string | null;
  /** The evaluation the go decision used (latest on or before the launch); null → nothing to compare with. */
  evaluation: { evaluationId: string; input: CandidateInput; policyVersion: string | null } | null;
}

export type ReadingStatus = "READY" | "INCOMPLETE" | "FAILED";

export interface ReadingProvenance { field: string; source: string; estimated: boolean }

export interface LaunchReading {
  trackingId: string;
  productId: string;
  marketplace: MarketplaceId;
  readAt: string;
  status: ReadingStatus;
  mode: LaunchSales["mode"];
  source: LaunchSales["source"];
  from: string;
  to: string;
  observedDays: number;
  /** Enough days for the calibration (CALIBRATION_POLICY.minObservedDays). */
  mature: boolean;
  maturesOn: string;
  units: number | null;
  orders: number | null;
  grossRevenue: number | null;
  currency: string;
  avgSellingPrice: number | null;
  economics: {
    netRevenue: number; netProfit: number; netMargin: number; roi: number; landedCost: number;
    referralRate: number; fulfillmentFee: number; affiliateCost: number; complete: boolean; assumptions: string[];
  } | null;
  /** The launch result without what the APIs do not give (TACoS): the CEO completes it. */
  draft: Omit<LaunchOutcome, "tacos"> | null;
  provenance: ReadingProvenance[];
  /** Blocking: the reading cannot become a launch result. */
  problems: string[];
  /** Non-blocking caveats shown next to the figures. */
  notes: string[];
  errors: SyncStepError[];
  truncated: boolean;
  evaluationId: string | null;
  policyVersion: string | null;
  apiCalls: number;
}

const DAY = 86_400_000;

/**
 * Sales → launch result draft. The margin is the Gatekeeper's own unit economics (computeUnitEconomics, never
 * re-implemented) on the evaluation's candidate with what is now known for real: the average price buyers paid,
 * the marketplace's fees at that price and, on TikTok, the affiliate commissions actually settled. Landed cost,
 * returns and storage stay those of the evaluation and are labelled as estimates: the draft does not fill
 * `landedCostPerUnit` (that field is for a real landed cost; filling it with the forecast would hide the error).
 */
export function buildLaunchReading(target: LaunchTarget, sales: LaunchSales, readAt: Date, policy: CalibrationPolicy = CALIBRATION_POLICY): LaunchReading {
  const observedDays = Math.max(0, Math.floor((Date.parse(sales.to) - Date.parse(sales.from)) / DAY));
  const out: LaunchReading = {
    trackingId: target.trackingId, productId: target.productId, marketplace: target.marketplace, readAt: readAt.toISOString(),
    status: "READY", mode: sales.mode, source: sales.source, from: sales.from, to: sales.to, observedDays,
    mature: observedDays >= policy.minObservedDays,
    maturesOn: new Date(Date.parse(target.launchedAt) + policy.minObservedDays * DAY).toISOString().slice(0, 10),
    units: sales.units, orders: sales.orders, grossRevenue: sales.grossRevenue, currency: sales.currency,
    avgSellingPrice: null, economics: null, draft: null, provenance: [], problems: [], notes: [], errors: sales.errors,
    truncated: sales.truncated, evaluationId: target.evaluation?.evaluationId ?? null, policyVersion: target.evaluation?.policyVersion ?? null,
    apiCalls: sales.calls,
  };
  const label = sales.source === "SP_API_SALES" ? "SP-API Sales (pedidos)" : sales.source === "TIKTOK_SETTLEMENTS" ? "TikTok Shop liquidaciones" : "—";
  const sandbox = sales.mode === "SANDBOX" ? " (SANDBOX)" : "";

  if (sales.units === null || sales.grossRevenue === null) {
    out.status = "FAILED";
    out.problems.push(sales.errors.length ? `No se pudieron leer las ventas: ${sales.errors.map((e) => `${e.step}: ${e.message}`).join(" · ")}` : "El conector no devolvió ventas.");
    return out;
  }
  if (sales.truncated) out.notes.push("La lectura llegó al tope de páginas de la política: las cifras cubren solo parte del periodo.");
  if (sales.source === "TIKTOK_SETTLEMENTS") out.notes.push("TikTok cuenta los pedidos liquidados (entregados): los más recientes aún no aparecen.");
  out.provenance.push({ field: "Unidades y pedidos", source: `${label}${sandbox}`, estimated: false });

  const ev = target.evaluation;
  if (!ev) { out.status = "INCOMPLETE"; out.problems.push("El producto no tiene ninguna evaluación del Gatekeeper: no hay previsión con la que comparar."); return out; }
  const market = ev.input.markets.find((m) => m.marketplace === target.marketplace);
  if (!market) { out.status = "INCOMPLETE"; out.problems.push(`La evaluación ${ev.evaluationId} no incluye ${target.marketplace}: no hay previsión para ese marketplace.`); return out; }
  if (sales.units <= 0 || sales.grossRevenue <= 0) {
    out.status = "INCOMPLETE";
    out.problems.push(`Sin ventas entre ${sales.from.slice(0, 10)} y ${sales.to.slice(0, 10)}: si el resultado es definitivo, regístralo a mano (unidades 0 o discontinuado).`);
    return out;
  }

  const avg = sales.grossRevenue / sales.units;
  out.avgSellingPrice = Math.round(avg * 100) / 100;
  out.provenance.push({ field: "Precio medio", source: `${label}: ventas / unidades${sandbox}`, estimated: false });

  let candidate: CandidateInput = { ...ev.input, markets: ev.input.markets.map((m) => (m.marketplace === target.marketplace ? { ...m, sellingPrice: avg } : m)) };
  if (sales.fees) {
    candidate = applyFeeQuotes(candidate, [sales.fees]).input;
    out.provenance.push({ field: "Comisión y logística", source: sales.fees.sourceLabel, estimated: sales.fees.estimated });
  } else {
    out.provenance.push({ field: "Comisión y logística", source: `evaluación ${ev.evaluationId}`, estimated: true });
    out.notes.push("Tarifas de la evaluación: el marketplace no devolvió las de este precio.");
  }
  let m = candidate.markets.find((x) => x.marketplace === target.marketplace)!;
  if (sales.affiliateCost !== null && MARKETPLACE_PROFILES[target.marketplace].channel === "TIKTOK") {
    // Settled commissions per unit, expressed in the Gatekeeper's model: cost = rate × share × netRevenue × (1 − returns).
    const vat = m.vatRate ?? MARKETPLACE_PROFILES[target.marketplace].vatRate;
    const perUnit = sales.affiliateCost / sales.units;
    const base = (avg / (1 + vat)) * (1 - m.returnRate);
    m = { ...m, affiliateCommissionRate: base > 0 ? perUnit / base : 0, affiliateOrderShare: 1 };
    candidate = { ...candidate, markets: candidate.markets.map((x) => (x.marketplace === target.marketplace ? m : x)) };
    out.provenance.push({ field: "Comisión de afiliados", source: `${label}${sandbox}`, estimated: false });
  }
  out.provenance.push({ field: "Coste aterrizado, devoluciones y almacenaje", source: `evaluación ${ev.evaluationId} (previsión)`, estimated: true });

  const ue = computeUnitEconomics(candidate.product, candidate.sourcing, m, candidate.fx);
  out.economics = {
    netRevenue: ue.netRevenue, netProfit: ue.netProfit, netMargin: ue.netMargin, roi: ue.roi, landedCost: ue.landed.total,
    referralRate: ue.grossPrice > 0 ? ue.referralFee / ue.grossPrice : 0, fulfillmentFee: ue.fulfillmentFee, affiliateCost: ue.affiliateCost,
    complete: ue.complete, assumptions: ue.assumptions,
  };
  if (!ue.complete) { out.status = "INCOMPLETE"; out.problems.push(`Faltan tarifas para calcular el margen: ${ue.missing.join(", ")}.`); return out; }
  if (observedDays < 1) { out.status = "INCOMPLETE"; out.problems.push("Menos de un día de ventas."); return out; }

  const draft = {
    marketplace: target.marketplace, launchedAt: new Date(target.launchedAt).toISOString(), observedDays,
    unitsSold: sales.units, avgSellingPrice: out.avgSellingPrice, netMargin: ue.netMargin, roi: ue.roi,
  };
  const check = launchOutcomeSchema.safeParse({ ...draft, tacos: 0 });
  if (!check.success) { out.status = "INCOMPLETE"; out.problems.push(check.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")); return out; }
  out.draft = draft;
  if (!out.mature) out.notes.push(`Aún no cuenta para la calibración: madura el ${out.maturesOn} (${policy.minObservedDays} días de ventas).`);
  return out;
}

/** The draft plus what the CEO adds (TACoS, and optionally what no connector gives yet) → a launch result. */
export function completeLaunchOutcome(
  draft: Omit<LaunchOutcome, "tacos">,
  extra: { tacos: number } & Partial<Pick<LaunchOutcome, "acos" | "rating" | "returnRate" | "landedCostPerUnit" | "discontinued">>,
): LaunchOutcome {
  const clean = Object.fromEntries(Object.entries(extra).filter(([, v]) => v !== undefined && v !== null));
  return launchOutcomeSchema.parse({ ...draft, ...clean });
}
