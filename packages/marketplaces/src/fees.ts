import {
  estimateWfsFee, MARKETPLACE_PROFILES, referralCategory, referralFeeFor, TIKTOK_SHOP_REFERRAL, WALMART_US_REFERRAL, WALMART_WFS,
  type CandidateInput, type MarketEconomicsInput, type MarketplaceId,
} from "@evolvix/gatekeeper";
import type { ConnectorMode, FeeQuote, ListingRef } from "./types.js";

export const RATE_CARD_LABEL = "Rate card";

/**
 * Fee quote from the published rate cards (Walmart referral + WFS, TikTok Shop commission).
 * Always `estimated: true`. Returns null for Amazon (real fees come from SP-API).
 */
export function rateCardQuote(listing: ListingRef, mode: ConnectorMode): FeeQuote | null {
  const profile = MARKETPLACE_PROFILES[listing.marketplace];
  const price = listing.sellingPrice;
  if (profile.channel === "WALMART") {
    const cat = referralCategory(WALMART_US_REFERRAL, listing.categoryPath);
    const ref = referralFeeFor(cat, price);
    const wfs = estimateWfsFee(listing.dimensions, price);
    const fulfillmentFee = wfs.ok ? wfs.fee : null;
    return {
      marketplace: listing.marketplace, externalId: listing.externalId, price, currency: profile.currency,
      referralFee: ref.fee, referralRate: ref.effectiveRate, fulfillmentFee, otherFees: 0,
      totalFees: ref.fee + (fulfillmentFee ?? 0),
      source: "WALMART_RATE_CARD",
      sourceLabel: `${RATE_CARD_LABEL} ${WALMART_US_REFERRAL.version} (${cat.label}) + ${WALMART_WFS.version}`,
      version: `${WALMART_US_REFERRAL.version}+${WALMART_WFS.version}`, asOf: WALMART_US_REFERRAL.asOf, estimated: true, mode,
      details: [
        { type: `referral:${cat.key}`, amount: ref.fee },
        ...(wfs.ok ? [{ type: `wfs:${wfs.shippingWeightLb}lb`, amount: wfs.fee }] : []),
      ],
    };
  }
  if (profile.channel === "TIKTOK") {
    const card = TIKTOK_SHOP_REFERRAL[profile.region === "US" ? "US" : profile.region === "UK" ? "UK" : "EU"];
    const cat = referralCategory(card, listing.categoryPath);
    const ref = referralFeeFor(cat, price);
    return {
      marketplace: listing.marketplace, externalId: listing.externalId, price, currency: profile.currency,
      referralFee: ref.fee, referralRate: ref.effectiveRate, fulfillmentFee: null, otherFees: 0, totalFees: ref.fee,
      source: "TIKTOK_RATE_CARD", sourceLabel: `${RATE_CARD_LABEL} ${card.version}`, version: card.version, asOf: card.asOf,
      estimated: true, mode, details: [{ type: `referral:${cat.key}`, amount: ref.fee }],
    };
  }
  return null;
}

export interface FeeChange {
  marketplace: MarketplaceId;
  field: "referralRate" | "fulfillmentFee";
  before: number | null;
  after: number;
  source: string;
}

/**
 * Two fee values are the same if they differ by less than 1e-9: stored inputs go through JSONB and
 * Decimal columns, and a value that only lost float noise must not trigger a re-evaluation.
 */
const same = (a: number | undefined, b: number) => a !== undefined && Math.abs(a - b) < 1e-9;

/**
 * Put fee quotes into a candidate. Precedence (CLAUDE.md rule 5):
 *  - a real quote (SP-API estimate, settlements) replaces whatever the input had;
 *  - a rate-card estimate only fills a fee the analyst left empty, or refreshes one a previous rate
 *    card filled. It never replaces a value typed by a person (no `feeSource`) nor a real quote.
 * Pure: returns a new candidate and the list of changes.
 */
export function applyFeeQuotes(input: CandidateInput, quotes: FeeQuote[]): { input: CandidateInput; changes: FeeChange[] } {
  const changes: FeeChange[] = [];
  const markets = input.markets.map((m): MarketEconomicsInput => {
    const q = quotes.find((x) => x.marketplace === m.marketplace);
    if (!q) return m;
    const next: MarketEconomicsInput = { ...m, feeSource: { ...m.feeSource } };
    const replaceable = (field: "referral" | "fulfillment", value: number | undefined) =>
      !q.estimated || value === undefined || (m.feeSource?.[field]?.startsWith(RATE_CARD_LABEL) ?? false);

    if (replaceable("referral", m.referralRate) && !same(m.referralRate, q.referralRate)) {
      changes.push({ marketplace: m.marketplace, field: "referralRate", before: m.referralRate ?? null, after: q.referralRate, source: q.sourceLabel });
      next.referralRate = q.referralRate;
      next.feeSource!.referral = q.sourceLabel;
    }
    if (q.fulfillmentFee !== null && replaceable("fulfillment", m.fulfillmentFee) && !same(m.fulfillmentFee, q.fulfillmentFee)) {
      changes.push({ marketplace: m.marketplace, field: "fulfillmentFee", before: m.fulfillmentFee ?? null, after: q.fulfillmentFee, source: q.sourceLabel });
      next.fulfillmentFee = q.fulfillmentFee;
      next.feeSource!.fulfillment = q.sourceLabel;
    }
    if (!next.feeSource!.referral && !next.feeSource!.fulfillment) delete next.feeSource;
    return next;
  });
  return { input: { ...input, markets }, changes };
}
