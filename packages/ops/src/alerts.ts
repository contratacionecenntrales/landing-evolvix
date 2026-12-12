import { DEFAULT_POLICY, type GatekeeperPolicy, type GatekeeperResult, type MarketplaceId, type Verdict } from "@evolvix/gatekeeper";
import type { FeeQuote, ListingSync, MarketObservation } from "@evolvix/marketplaces";
import { OPS_POLICY, type OpsPolicy } from "./policy.js";

export type AlertSeverity = "CRITICAL" | "WARNING" | "INFO";
export type AlertKind =
  | "AMAZON_RETAIL_ENTERED" | "UNDERCUT" | "PRICE_DROP" | "BSR_WORSENED" | "OFFER_SURGE"
  | "FEE_INCREASE" | "VERDICT_DOWNGRADE" | "MARGIN_BELOW_FLOOR" | "MARGIN_EROSION" | "SYNC_FAILED"
  // F8: weekly pipeline stress watch (portfolio-watch.ts)
  | "FINALIST_LOST" | "NEW_FINALIST" | "CUSHION_ERODED" | "SCENARIO_BROKEN" | "CUSHION_THIN"
  // F11: weekly sales of launched products (sales.ts)
  | "SALES_READ_FAILED"
  | "STOCKOUT_RISK"
  | "REORDER_NOW"
  // Mejora 5: competitor watch between Xray exports (competitors.ts)
  | "COMPETITOR_NEW_ENTRANT" | "COMPETITOR_PRICE_DROP" | "COMPETITOR_REVIEW_SURGE" | "COMPETITOR_BSR_JUMP";

export const SEVERITY_RANK: Record<AlertSeverity, number> = { CRITICAL: 0, WARNING: 1, INFO: 2 };

/**
 * An alert condition found in a scan. `stateful` alerts describe a current state (Amazon sells,
 * margin under the floor…) and close themselves when the state disappears; event alerts (a price
 * drop between two observations) stay open until the CEO acknowledges them.
 */
export interface DetectedAlert {
  kind: AlertKind;
  severity: AlertSeverity;
  /** Dedupe key: one OPEN alert per key. */
  key: string;
  productId: string;
  listingId: string | null;
  marketplace: MarketplaceId | null;
  title: string;
  body: string;
  data: Record<string, unknown>;
  stateful: boolean;
}

const pct = (x: number) => `${(x * 100).toFixed(1).replace(".", ",")} %`;
const money = (x: number, c: string) => `${x.toFixed(2).replace(".", ",")} ${c}`;

/** Alerts from what the marketplace shows now vs the previous observation. */
export function observationAlerts(
  sync: Pick<ListingSync, "listing">, prev: MarketObservation | null, curr: MarketObservation, policy: OpsPolicy = OPS_POLICY,
): DetectedAlert[] {
  const l = sync.listing;
  const a = policy.alerts;
  const base = { productId: l.productId, listingId: l.listingId, marketplace: l.marketplace };
  const out: DetectedAlert[] = [];
  const name = `${l.productName} (${l.marketplace})`;

  if (curr.amazonRetailOffer) {
    out.push({ ...base, kind: "AMAZON_RETAIL_ENTERED", severity: "CRITICAL", stateful: true, key: `AMAZON_RETAIL_ENTERED:${l.listingId}`,
      title: `Amazon Retail vende en ${name}`,
      body: `Amazon vende directamente el ASIN de referencia ${curr.externalId}${curr.price !== undefined ? ` (Buy Box ${money(curr.price, curr.currency)})` : ""}. `
        + "Riesgo de perder el Buy Box y de guerra de precios: revisar el posicionamiento antes de comprar stock.",
      data: { asin: curr.externalId, buyBox: curr.price ?? null, offers: curr.offerCount ?? null, wasPresent: prev?.amazonRetailOffer ?? null } });
  }
  if (curr.price !== undefined && curr.price < l.sellingPrice * (1 - a.undercutPct)) {
    const gap = 1 - curr.price / l.sellingPrice;
    out.push({ ...base, kind: "UNDERCUT", severity: "WARNING", stateful: true, key: `UNDERCUT:${l.listingId}`,
      title: `El mercado está un ${pct(gap)} por debajo de nuestro precio en ${name}`,
      body: `Buy Box ${money(curr.price, curr.currency)} frente a nuestro precio ${money(l.sellingPrice, curr.currency)}. `
        + "Recalcular el escandallo a precio de mercado o justificar el premium con la diferenciación.",
      data: { buyBox: curr.price, ourPrice: l.sellingPrice, gap } });
  }
  if (prev?.price !== undefined && curr.price !== undefined && curr.price <= prev.price * (1 - a.priceDropPct)) {
    const drop = 1 - curr.price / prev.price;
    out.push({ ...base, kind: "PRICE_DROP", severity: "WARNING", stateful: false, key: `PRICE_DROP:${l.listingId}`,
      title: `Caída de precio del ${pct(drop)} en ${name}`,
      body: `El Buy Box pasó de ${money(prev.price, curr.currency)} a ${money(curr.price, curr.currency)} entre ${prev.observedAt.slice(0, 10)} y ${curr.observedAt.slice(0, 10)}.`,
      data: { from: prev.price, to: curr.price, drop, fromAt: prev.observedAt, toAt: curr.observedAt } });
  }
  if (prev?.bsr !== undefined && curr.bsr !== undefined && curr.bsr >= prev.bsr * (1 + a.bsrWorsenPct)) {
    out.push({ ...base, kind: "BSR_WORSENED", severity: "INFO", stateful: false, key: `BSR_WORSENED:${l.listingId}`,
      title: `El BSR empeora un ${pct(curr.bsr / prev.bsr - 1)} en ${name}`,
      body: `BSR ${prev.bsr} → ${curr.bsr}${curr.bsrCategory ? ` en ${curr.bsrCategory}` : ""}: la demanda del ASIN de referencia se enfría.`,
      data: { from: prev.bsr, to: curr.bsr, category: curr.bsrCategory ?? null } });
  }
  if (prev?.offerCount !== undefined && curr.offerCount !== undefined
    && curr.offerCount - prev.offerCount >= a.offerSurgeMin && curr.offerCount >= prev.offerCount * (1 + a.offerSurgePct)) {
    out.push({ ...base, kind: "OFFER_SURGE", severity: "INFO", stateful: false, key: `OFFER_SURGE:${l.listingId}`,
      title: `Entran vendedores en ${name}: ${prev.offerCount} → ${curr.offerCount} ofertas`,
      body: "Más ofertas sobre el mismo ASIN suelen anticipar presión en precio.",
      data: { from: prev.offerCount, to: curr.offerCount } });
  }
  return out;
}

/** Fee increase between two quotes of the same source (a change of source is not an increase). */
export function feeAlerts(
  sync: Pick<ListingSync, "listing">, prev: FeeQuote | null, curr: FeeQuote, policy: OpsPolicy = OPS_POLICY,
): DetectedAlert[] {
  if (!prev || prev.source !== curr.source || prev.price !== curr.price) return [];
  const delta = curr.totalFees - prev.totalFees;
  if (delta < policy.alerts.feeIncreaseAbs && (prev.totalFees <= 0 || delta / prev.totalFees < policy.alerts.feeIncreasePct)) return [];
  const l = sync.listing;
  return [{
    kind: "FEE_INCREASE", severity: "WARNING", stateful: false, key: `FEE_INCREASE:${l.listingId}`,
    productId: l.productId, listingId: l.listingId, marketplace: l.marketplace,
    title: `Suben las tarifas de ${l.productName} (${l.marketplace}): +${money(delta, curr.currency)} por unidad`,
    body: `Tarifas a ${money(curr.price, curr.currency)}: ${money(prev.totalFees, curr.currency)} → ${money(curr.totalFees, curr.currency)} `
      + `(comisión ${money(prev.referralFee, curr.currency)} → ${money(curr.referralFee, curr.currency)}; logística `
      + `${prev.fulfillmentFee === null ? "—" : money(prev.fulfillmentFee, curr.currency)} → ${curr.fulfillmentFee === null ? "—" : money(curr.fulfillmentFee, curr.currency)}). Fuente: ${curr.sourceLabel}.`,
    data: { from: prev.totalFees, to: curr.totalFees, delta, source: curr.source },
  }];
}

const VERDICT_RANK: Record<Verdict, number> = { PASS: 2, REVIEW: 1, REJECT: 0 };

export interface EvaluationRef {
  evaluationId: string;
  productId: string;
  productName: string;
  primary: MarketplaceId;
  result: GatekeeperResult;
}

/** State alert on the current evaluation: primary net margin under the Gatekeeper floor. */
export function evaluationStateAlerts(curr: EvaluationRef, gk: GatekeeperPolicy = DEFAULT_POLICY): DetectedAlert[] {
  const ue = curr.result.unitEconomics[curr.primary];
  if (!ue || !ue.complete || ue.netMargin >= gk.unitEconomics.minNetMargin) return [];
  return [{
    kind: "MARGIN_BELOW_FLOOR", severity: "CRITICAL", stateful: true, key: `MARGIN_BELOW_FLOOR:${curr.productId}`,
    productId: curr.productId, listingId: null, marketplace: curr.primary,
    title: `${curr.productName}: margen neto ${pct(ue.netMargin)} por debajo del mínimo ${pct(gk.unitEconomics.minNetMargin)}`,
    body: `Con las tarifas actuales (${ue.feeSources.referral}; logística: ${ue.feeSources.fulfillment}) el beneficio es ${money(ue.netProfit, ue.currency)} por pedido en ${curr.primary}. Knockout del Gatekeeper (métrica 3).`,
    data: { evaluationId: curr.evaluationId, netMargin: ue.netMargin, floor: gk.unitEconomics.minNetMargin, netProfit: ue.netProfit },
  }];
}

/** Event alerts between the previous evaluation and the re-evaluation with fresh fees. */
export function evaluationChangeAlerts(prev: EvaluationRef, curr: EvaluationRef, policy: OpsPolicy = OPS_POLICY): DetectedAlert[] {
  const out: DetectedAlert[] = [];
  const base = { productId: curr.productId, listingId: null, marketplace: curr.primary };
  if (VERDICT_RANK[curr.result.verdict] < VERDICT_RANK[prev.result.verdict]) {
    out.push({ ...base, kind: "VERDICT_DOWNGRADE", severity: "CRITICAL", stateful: false, key: `VERDICT_DOWNGRADE:${curr.productId}`,
      title: `${curr.productName}: el veredicto baja de ${prev.result.verdict} a ${curr.result.verdict}`,
      body: `Re-evaluación con tarifas actualizadas: ${prev.result.totalScore} → ${curr.result.totalScore} puntos. ${curr.result.verdictReasons.slice(0, 2).join(" ")}`,
      data: { from: prev.result.verdict, to: curr.result.verdict, scoreFrom: prev.result.totalScore, scoreTo: curr.result.totalScore, evaluationId: curr.evaluationId } });
  }
  const p = prev.result.unitEconomics[prev.primary];
  const c = curr.result.unitEconomics[curr.primary];
  if (p && c && p.complete && c.complete && p.netMargin - c.netMargin >= policy.alerts.marginErosionPts) {
    out.push({ ...base, kind: "MARGIN_EROSION", severity: "WARNING", stateful: false, key: `MARGIN_EROSION:${curr.productId}`,
      title: `${curr.productName}: el margen cae ${((p.netMargin - c.netMargin) * 100).toFixed(1).replace(".", ",")} puntos`,
      body: `Margen neto en ${curr.primary}: ${pct(p.netMargin)} → ${pct(c.netMargin)} tras actualizar tarifas.`,
      data: { from: p.netMargin, to: c.netMargin, evaluationId: curr.evaluationId } });
  }
  return out;
}

export function syncErrorAlert(sync: ListingSync): DetectedAlert[] {
  if (!sync.errors.length) return [];
  const l = sync.listing;
  return [{
    kind: "SYNC_FAILED", severity: "WARNING", stateful: true, key: `SYNC_FAILED:${l.listingId}`,
    productId: l.productId, listingId: l.listingId, marketplace: l.marketplace,
    title: `Sincronización incompleta de ${l.productName} (${l.marketplace})`,
    body: sync.errors.map((e) => `${e.step}: ${e.message}`).join(" · "),
    data: { errors: sync.errors },
  }];
}

export interface OpenAlertRef { id: string; key: string; stateful: boolean; productId: string; listingId: string | null }

/**
 * Close stateful alerts whose condition was not detected again, within what this scan covered.
 * Event alerts are never auto-closed. Duplicated keys in `detected` collapse to the first.
 */
export function reconcileAlerts(
  open: OpenAlertRef[], detected: DetectedAlert[], scope: { productIds: string[]; listingIds: string[] },
): { upsert: DetectedAlert[]; resolve: string[] } {
  const seen = new Set<string>();
  const upsert = detected.filter((d) => (seen.has(d.key) ? false : (seen.add(d.key), true)));
  const resolve = open
    .filter((o) => o.stateful && !seen.has(o.key))
    .filter((o) => (o.listingId ? scope.listingIds.includes(o.listingId) : scope.productIds.includes(o.productId)))
    .map((o) => o.id);
  return { upsert, resolve };
}
