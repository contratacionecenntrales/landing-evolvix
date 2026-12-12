import type { Currency, FxRates, MarketEconomicsInput, MarketplaceId, ProductSpec, SourcingInput } from "../types.js";
import { FEE_SCHEDULE_AS_OF, MARKETPLACE_PROFILES } from "./fee-schedules/marketplaces.js";
import { AMAZON_US_FBA_AS_OF, AMAZON_US_STORAGE_PER_CUFT_MONTH, estimateAmazonUsFbaFee } from "./fee-schedules/amazon-us-fba.js";
import { computeLandedCost, type LandedCost } from "./landed-cost.js";
import { volumeCubicFeet } from "./units.js";

/** Default TikTok affiliate assumptions when the caller does not provide them. */
export const TIKTOK_DEFAULT_AFFILIATE_RATE = 0.15;
export const TIKTOK_DEFAULT_AFFILIATE_SHARE = 0.5;

export interface UnitEconomics {
  marketplace: MarketplaceId;
  currency: Currency;
  /** False when a required fee (e.g. fulfilment outside Amazon US) was not supplied. */
  complete: boolean;
  missing: string[];
  assumptions: string[];

  grossPrice: number;
  vatRate: number;
  vatAmount: number;
  /** Price net of VAT — the revenue base for margin. */
  netRevenue: number;

  referralFee: number;
  digitalServicesFee: number;
  fulfillmentFee: number;
  fulfillmentFeeEstimated: boolean;
  /** Provenance of each fee actually used: the caller's source, "input", a schedule or "missing". */
  feeSources: { referral: string; fulfillment: string };
  storageCost: number;
  affiliateCost: number;
  /** Expected cost of returns per order shipped. */
  returnsCost: number;
  landed: LandedCost;

  totalCosts: number;
  /** Profit per order before advertising. */
  netProfit: number;
  /** netProfit / netRevenue. */
  netMargin: number;
  /** netProfit / landed.total. */
  roi: number;
  /** Max ACOS before advertising wipes out profit: netProfit / grossPrice. */
  breakEvenAcos: number;
}

/**
 * Expected per-order profit for one marketplace.
 *
 * Returns model (per order shipped, r = return rate, u = unsellable share, R = net revenue,
 * F = referral fee, A = refund admin fee, P = return processing fee, L = landed cost):
 *   E[profit] = (1−r)·R − [(1−r)·F + r·A] − FF − [L − r·(1−u)·L] − r·P − …
 *             = R − F − FF − L − r·(R − F + A + P − (1−u)·L) − …
 * so returnsCost = r·(R − F + A + P − (1−u)·L). The outbound fulfilment fee is never refunded.
 */
export function computeUnitEconomics(
  product: ProductSpec,
  sourcing: SourcingInput,
  market: MarketEconomicsInput,
  fx: FxRates,
): UnitEconomics {
  const profile = MARKETPLACE_PROFILES[market.marketplace];
  const assumptions: string[] = [];
  const missing: string[] = [];
  const currency = profile.currency;

  const vatRate = market.vatRate ?? profile.vatRate;
  if (market.vatRate === undefined && vatRate > 0) assumptions.push(`VAT ${pct(vatRate)} standard rate (${profile.id})`);
  const grossPrice = market.sellingPrice;
  const netRevenue = grossPrice / (1 + vatRate);
  const vatAmount = grossPrice - netRevenue;

  const referralRate = market.referralRate ?? profile.defaultReferralRate;
  const feeSources = { referral: "input", fulfillment: "input" };
  if (market.referralRate === undefined) {
    assumptions.push(`Referral rate default ${pct(referralRate)}`);
    feeSources.referral = `default ${FEE_SCHEDULE_AS_OF}`;
  } else if (market.feeSource?.referral) {
    feeSources.referral = market.feeSource.referral;
    assumptions.push(`Referral ${pct(referralRate)} from ${market.feeSource.referral}`);
  }
  const referralFee = Math.max(profile.minReferralFee, referralRate * grossPrice);

  let fulfillmentFee = 0;
  let fulfillmentFeeEstimated = false;
  if (market.fulfillmentFee !== undefined) {
    fulfillmentFee = market.fulfillmentFee;
    if (market.feeSource?.fulfillment) {
      feeSources.fulfillment = market.feeSource.fulfillment;
      assumptions.push(`Fulfilment fee from ${market.feeSource.fulfillment}`);
    }
  } else if (market.marketplace === "AMAZON_US") {
    const est = estimateAmazonUsFbaFee(product.dimensions);
    fulfillmentFee = est.fee;
    fulfillmentFeeEstimated = true;
    assumptions.push(`FBA fee estimated from reference schedule (${est.sizeTier.tier})`);
    feeSources.fulfillment = `reference schedule ${AMAZON_US_FBA_AS_OF}`;
  } else {
    missing.push("fulfillmentFee");
    feeSources.fulfillment = "missing";
  }

  const digitalServicesFee = profile.digitalServicesFeeRate * (referralFee + fulfillmentFee);

  let storageCost: number;
  if (market.storageCostPerUnitMonth !== undefined) {
    storageCost = market.storageCostPerUnitMonth * market.avgMonthsInStorage;
  } else if (market.marketplace === "AMAZON_US") {
    storageCost = volumeCubicFeet(product.dimensions) * AMAZON_US_STORAGE_PER_CUFT_MONTH * market.avgMonthsInStorage;
    assumptions.push("Storage from Amazon US annualised standard-size rate");
  } else {
    storageCost = 0;
    assumptions.push("Storage cost not supplied → 0");
  }

  let affiliateRate = market.affiliateCommissionRate ?? 0;
  let affiliateShare = market.affiliateOrderShare ?? 0;
  if (profile.channel === "TIKTOK") {
    if (market.affiliateCommissionRate === undefined) {
      affiliateRate = TIKTOK_DEFAULT_AFFILIATE_RATE;
      assumptions.push(`Affiliate commission default ${pct(affiliateRate)}`);
    }
    if (market.affiliateOrderShare === undefined) {
      affiliateShare = TIKTOK_DEFAULT_AFFILIATE_SHARE;
      assumptions.push(`Affiliate order share default ${pct(affiliateShare)}`);
    }
  }
  const r = market.returnRate;
  // Commission is clawed back on returned orders.
  const affiliateCost = affiliateRate * affiliateShare * netRevenue * (1 - r);

  const landed = computeLandedCost(product, sourcing, market, profile.region, currency, vatRate, fx);
  if (market.inboundFeePerUnit === undefined) assumptions.push("Inbound placement fee not supplied → 0");

  const refundAdminFee = Math.min(profile.refundAdminFeeCap, profile.refundAdminFeeRate * referralFee);
  const returnProcessing = market.returnProcessingFee ?? 0;
  const returnsCost =
    r * (netRevenue - referralFee + refundAdminFee + returnProcessing - (1 - market.unsellableReturnShare) * landed.total);

  const totalCosts =
    referralFee + digitalServicesFee + fulfillmentFee + storageCost + affiliateCost + returnsCost + landed.total;
  const netProfit = netRevenue - totalCosts;

  return {
    marketplace: market.marketplace,
    currency,
    complete: missing.length === 0,
    missing,
    assumptions,
    grossPrice,
    vatRate,
    vatAmount,
    netRevenue,
    referralFee,
    digitalServicesFee,
    fulfillmentFee,
    fulfillmentFeeEstimated,
    feeSources,
    storageCost,
    affiliateCost,
    returnsCost,
    landed,
    totalCosts,
    netProfit,
    netMargin: netRevenue > 0 ? netProfit / netRevenue : Number.NEGATIVE_INFINITY,
    roi: landed.total > 0 ? netProfit / landed.total : Number.POSITIVE_INFINITY,
    breakEvenAcos: grossPrice > 0 ? netProfit / grossPrice : 0,
  };
}

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
