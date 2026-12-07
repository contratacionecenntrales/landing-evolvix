import type { MarketplaceId } from "@evolvix/gatekeeper";
import type { ConnectorMode, FeeQuote, MarketObservation } from "../types.js";
import type { TikTokOrderStatement, TikTokProduct } from "./client.js";

const num = (s: string | undefined): number => (s === undefined || s === "" ? 0 : Math.abs(Number(s)));

export function tiktokObservation(
  marketplace: MarketplaceId, product: TikTokProduct, observedAt: string, mode: ConnectorMode,
): MarketObservation {
  const prices = product.skus.map((s) => Number(s.price.sale_price ?? s.price.tax_exclusive_price)).filter((p) => Number.isFinite(p) && p > 0);
  const obs: MarketObservation = {
    marketplace, externalId: product.id, observedAt, source: "TIKTOK_SHOP_API", mode,
    currency: product.skus[0]?.price.currency ?? "USD", title: product.title, status: product.status,
  };
  if (prices.length) obs.price = Math.min(...prices);
  return obs;
}

export interface SettlementSample {
  orders: number;
  units: number;
  revenue: number;
  referral: number;
  transaction: number;
  affiliate: number;
  fulfilment: number;
}

/**
 * F10 data contract of the Finance statements: the field names (Finance 202309) are verified against the first
 * real shop. If settled lines exist but none carries the revenue or the referral fee, the names differ: a
 * silent 0 would make the effective commission 0 % and inflate the margin, so the step fails with the reason
 * (the gateway records it and keeps the published rate card).
 */
export class SettlementFieldsError extends Error {
  constructor(readonly missing: string[], readonly lines: number) {
    super(`Contrato de datos incumplido · liquidaciones TikTok Shop: ${lines} línea(s) del producto sin ${missing.join(" ni ")}. ` +
      "Los nombres de campo de Finance no coinciden con tiktok/map.ts: corrígelos antes de usar tasas efectivas (se mantiene la tabla publicada).");
    this.name = "SettlementFieldsError";
  }
}

/** Aggregate the settled SKU lines of one product across order statements. */
export function settlementSample(productId: string, statements: TikTokOrderStatement[]): SettlementSample {
  const s: SettlementSample = { orders: 0, units: 0, revenue: 0, referral: 0, transaction: 0, affiliate: 0, fulfilment: 0 };
  let lineCount = 0;
  let withRevenue = 0;
  let withReferral = 0;
  for (const st of statements) {
    const lines = st.sku_statement_transactions.filter((l) => l.product_id === productId);
    if (!lines.length) continue;
    s.orders++;
    for (const l of lines) {
      lineCount++;
      if (l.revenue_amount !== undefined && l.revenue_amount !== null) withRevenue++;
      if (l.referral_fee_amount !== undefined && l.referral_fee_amount !== null) withReferral++;
      s.units += l.quantity ?? 1;
      s.revenue += num(l.revenue_amount);
      s.referral += num(l.referral_fee_amount);
      s.transaction += num(l.transaction_fee_amount);
      s.affiliate += num(l.affiliate_commission_amount);
      s.fulfilment += num(l.fbt_fulfillment_fee_amount);
    }
  }
  const missing = [...(lineCount && !withRevenue ? ["revenue_amount"] : []), ...(lineCount && !withReferral ? ["referral_fee_amount"] : [])];
  if (missing.length) throw new SettlementFieldsError(missing, lineCount);
  return s;
}

/**
 * Effective rates from real settlements: referral = (referral + transaction fees) / revenue.
 * FBT fulfilment per unit only when FBT lines exist; otherwise the input value stays.
 */
export function tiktokSettlementQuote(
  marketplace: MarketplaceId, productId: string, price: number, currency: string, s: SettlementSample, asOf: string, mode: ConnectorMode,
): FeeQuote {
  const referralRate = s.revenue > 0 ? (s.referral + s.transaction) / s.revenue : 0;
  const referralFee = referralRate * price;
  const fulfillmentFee = s.fulfilment > 0 && s.units > 0 ? s.fulfilment / s.units : null;
  return {
    marketplace, externalId: productId, price, currency, referralFee, referralRate, fulfillmentFee, otherFees: 0,
    totalFees: referralFee + (fulfillmentFee ?? 0),
    source: "TIKTOK_SETTLEMENTS",
    sourceLabel: `TikTok Shop liquidaciones (${s.orders} pedidos, ${s.units} uds) ${asOf}${mode === "SANDBOX" ? " (SANDBOX)" : ""}`,
    version: "finance/202309", asOf, estimated: false, mode,
    details: [
      { type: "referral", amount: s.referral }, { type: "transaction", amount: s.transaction },
      { type: "affiliate", amount: s.affiliate }, { type: "fbt", amount: s.fulfilment }, { type: "revenue", amount: s.revenue },
    ],
  };
}
