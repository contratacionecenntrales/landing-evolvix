import {
  CALIBRATION_POLICY, computeUnitEconomics, launchOutcomeSchema, MARKETPLACE_PROFILES,
  type CalibrationPolicy, type CandidateInput, type LaunchOutcome, type MarketplaceId,
} from "@evolvix/gatekeeper";
import type { InventoryPlan } from "./inventory.js";
import { applyFeeQuotes, type LaunchAdvertising, type LaunchSales, type SyncStepError } from "@evolvix/marketplaces";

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

/**
 * F11·E2 · Sponsored Products of the launch. TACoS = spend / revenue without VAT of the same days (the same base as
 * the margin); ACOS = spend / attributed sales, as Amazon reports it. Null figures when the ads could not be read.
 */
export interface ReadingAdvertising {
  status: LaunchAdvertising["status"];
  mode: LaunchAdvertising["mode"];
  from: string | null;
  to: string | null;
  days: number;
  coversLaunch: boolean;
  spend: number | null;
  attributedSales: number | null;
  windowNetRevenue: number | null;
  acos: number | null;
  tacos: number | null;
  detail: string | null;
}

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
  /** Mejora 6 · stock cover, reorder point and suggested order (set by the sales job; null where nothing was planned). */
  inventory?: InventoryPlan | null;
  economics: {
    netRevenue: number; netProfit: number; netMargin: number; roi: number; landedCost: number;
    referralRate: number; fulfillmentFee: number; affiliateCost: number; complete: boolean; assumptions: string[];
  } | null;
  /** F11·E2 · Amazon Ads; null on channels without an ads connector (TikTok, Walmart). */
  advertising: ReadingAdvertising | null;
  /** TACoS read from Amazon Ads, offered to the CEO in the confirmation (never registered without them). */
  suggestedTacos: number | null;
  /** The launch result without the TACoS, which the CEO confirms (pre-filled when Amazon Ads gave it). */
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
    avgSellingPrice: null, economics: null, advertising: null, suggestedTacos: null, draft: null, provenance: [], problems: [], notes: [], errors: sales.errors,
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
  if (sales.advertising) out.advertising = readAdvertising(sales.advertising, m.vatRate ?? MARKETPLACE_PROFILES[target.marketplace].vatRate, out, MARKETPLACE_PROFILES[target.marketplace].channel === "TIKTOK");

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
    ...(out.advertising?.acos != null ? { acos: out.advertising.acos } : {}),
  };
  const check = launchOutcomeSchema.safeParse({ ...draft, tacos: 0 });
  if (!check.success) { out.status = "INCOMPLETE"; out.problems.push(check.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")); return out; }
  out.draft = draft;
  out.suggestedTacos = out.advertising?.tacos ?? null;
  if (!out.mature) out.notes.push(`Aún no cuenta para la calibración: madura el ${out.maturesOn} (${policy.minObservedDays} días de ventas).`);
  return out;
}

const pct = (x: number) => `${(x * 100).toFixed(1)} %`;

function readAdvertising(a: LaunchAdvertising, vat: number, out: LaunchReading, tiktok = false): ReadingAdvertising {
  const ads = tiktok ? "TikTok Ads" : "Amazon Ads";
  const sandbox = a.mode === "SANDBOX" ? " (SANDBOX)" : "";
  const r: ReadingAdvertising = {
    status: a.status, mode: a.mode, from: a.from, to: a.to, days: a.days, coversLaunch: a.coversLaunch,
    spend: a.spend, attributedSales: a.attributedSales, windowNetRevenue: null, acos: null, tacos: null, detail: a.detail,
  };
  if (a.status !== "READ" || a.spend === null) {
    out.notes.push(a.status === "UNCONFIGURED"
      ? `${ads} sin conectar: introduce el TACoS a mano.`
      : `Publicidad sin leer (${a.status}): ${a.detail ?? "sin detalle"}. Introduce el TACoS a mano o vuelve a leer.`);
    return r;
  }
  const net = a.windowGrossRevenue !== null ? a.windowGrossRevenue / (1 + vat) : null;
  r.windowNetRevenue = net;
  if (a.attributedSales && a.attributedSales > 0) r.acos = a.spend / a.attributedSales;
  if (net && net > 0) r.tacos = a.spend / net;
  else if (a.spend > 0) { out.notes.push("Hubo gasto publicitario sin ventas en esos días: el TACoS no se puede calcular; introdúcelo a mano."); }
  else r.tacos = 0;
  // the launch-result schema caps both ratios (5 = 500 %): above that it is not a usable figure
  if (r.tacos !== null && r.tacos > 5) { out.notes.push(`TACoS de ${pct(r.tacos)}: fuera de rango, introdúcelo a mano.`); r.tacos = null; }
  if (r.acos !== null && r.acos > 5) r.acos = null;

  const window = `${a.from} → ${a.to}${a.coversLaunch ? ", todo el lanzamiento" : `, últimos ${a.days} días`}`;
  if (tiktok) {
    // mejora 7 · TikTok API for Business: campaigns named with the product id; base = settled revenue of the reading
    out.provenance.push({ field: "Gasto publicitario y ACOS", source: `TikTok Ads · campañas con el id del producto en el nombre (${window})${sandbox}`, estimated: false });
    out.provenance.push({ field: "TACoS", source: `TikTok Ads gasto / ingresos liquidados de TikTok Shop (${window})${sandbox}`, estimated: false });
    if (a.detail) out.notes.push(`TikTok Ads: ${a.detail}.`);
    out.notes.push("TACoS de TikTok Ads sobre pedidos liquidados: los pedidos más recientes aún no lo están, así que el TACoS puede salir algo alto. Las campañas sin el id del producto en el nombre no cuentan.");
    return r;
  }
  out.provenance.push({ field: "Gasto publicitario y ACOS", source: `Amazon Ads · Sponsored Products (${window})${sandbox}`, estimated: false });
  out.provenance.push({ field: "TACoS", source: `Amazon Ads gasto / ventas sin IVA de SP-API Sales por día (${window})${sandbox}`, estimated: false });
  out.notes.push("TACoS de Amazon Ads solo con Sponsored Products: si también usas Sponsored Brands o Display, el TACoS real es mayor (añádelo al confirmar).");
  if (!a.coversLaunch) out.notes.push(`El TACoS y el ACOS son de los últimos ${a.days} días (Amazon guarda ~95 días de publicidad), no de todo el lanzamiento: el arranque suele costar más.`);
  return r;
}

/** The draft plus what the CEO adds (TACoS, and optionally what no connector gives yet) → a launch result. */
export function completeLaunchOutcome(
  draft: Omit<LaunchOutcome, "tacos">,
  extra: { tacos: number } & Partial<Pick<LaunchOutcome, "acos" | "rating" | "returnRate" | "landedCostPerUnit" | "discontinued">>,
): LaunchOutcome {
  const clean = Object.fromEntries(Object.entries(extra).filter(([, v]) => v !== undefined && v !== null));
  return launchOutcomeSchema.parse({ ...draft, ...clean });
}
