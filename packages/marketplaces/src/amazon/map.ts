import type { MarketplaceId } from "@evolvix/gatekeeper";
import type { ConnectorMode, FeeDetail, FeeQuote, MarketObservation } from "../types.js";
import type { AmazonMarketplace } from "./endpoints.js";
import type { CatalogItem, FeeDetailRaw, FeesEstimateResult, ItemOffersPayload } from "./sp-api.js";

/** Catalog + offers → observation. BSR = main display-group rank (the public "Best Sellers Rank"). */
export function amazonObservation(
  marketplace: MarketplaceId, mp: AmazonMarketplace, asin: string, catalog: CatalogItem | null, offers: ItemOffersPayload | null,
  observedAt: string, mode: ConnectorMode,
): MarketObservation {
  const summary = catalog?.summaries?.find((s) => s.marketplaceId === mp.id);
  const ranks = catalog?.salesRanks?.find((r) => r.marketplaceId === mp.id);
  const main = ranks?.displayGroupRanks?.[0] ?? ranks?.classificationRanks?.[0];
  const newOffers = offers?.Summary.LowestPrices?.filter((p) => p.condition.toLowerCase() === "new") ?? [];
  const landed = newOffers.map((p) => (p.LandedPrice ?? p.ListingPrice).Amount);
  const buyBox = offers?.Summary.BuyBoxPrices?.find((p) => p.condition.toLowerCase() === "new");
  const obs: MarketObservation = {
    marketplace, externalId: asin, observedAt, source: "AMAZON_SPAPI", mode, currency: mp.currency,
  };
  if (summary?.itemName) obs.title = summary.itemName;
  if (summary?.brand) obs.brand = summary.brand;
  if (main) { obs.bsr = main.rank; obs.bsrCategory = main.title; }
  else if (offers?.Summary.SalesRankings?.[0]) { obs.bsr = offers.Summary.SalesRankings[0].Rank; obs.bsrCategory = offers.Summary.SalesRankings[0].ProductCategoryId; }
  if (buyBox) obs.price = (buyBox.LandedPrice ?? buyBox.ListingPrice).Amount;
  if (landed.length) obs.lowestPrice = Math.min(...landed);
  if (offers) {
    obs.offerCount = offers.Summary.TotalOfferCount;
    obs.amazonRetailOffer = offers.Offers.some((o) => o.SellerId === mp.retailSellerId);
  }
  return obs;
}

const REFERRAL = "ReferralFee";
const FULFILMENT = "FBAFees";

/**
 * Fees estimate → quote. We take `FeeAmount` (before promotions and before the Digital Services
 * Fee, which the Gatekeeper adds itself from the marketplace profile) to avoid double counting.
 * Closing / per-item fees go to `otherFees` (reported, not modelled by the Gatekeeper today).
 */
export function amazonFeeQuote(
  marketplace: MarketplaceId, asin: string, price: number, currency: string, result: FeesEstimateResult, mode: ConnectorMode,
): FeeQuote {
  const list = result.FeesEstimate?.FeeDetailList ?? [];
  const amount = (t: string) => list.filter((f) => f.FeeType === t).reduce((s, f) => s + f.FeeAmount.Amount, 0);
  const referralFee = amount(REFERRAL);
  const hasFba = list.some((f) => f.FeeType === FULFILMENT);
  const fulfillmentFee = hasFba ? amount(FULFILMENT) : null;
  const otherFees = list.filter((f) => f.FeeType !== REFERRAL && f.FeeType !== FULFILMENT).reduce((s, f) => s + f.FeeAmount.Amount, 0);
  const asOf = (result.FeesEstimate?.TimeOfFeesEstimation ?? "").slice(0, 10);
  const details: FeeDetail[] = list.flatMap((f: FeeDetailRaw) => [
    { type: f.FeeType, amount: f.FeeAmount.Amount },
    ...(f.IncludedFeeDetailList ?? []).map((i) => ({ type: `${f.FeeType}.${i.FeeType}`, amount: i.FeeAmount.Amount })),
  ]);
  return {
    marketplace, externalId: asin, price, currency,
    referralFee, referralRate: price > 0 ? referralFee / price : 0,
    fulfillmentFee, otherFees, totalFees: referralFee + (fulfillmentFee ?? 0) + otherFees,
    source: "SP_API_FEES_ESTIMATE",
    sourceLabel: `SP-API getMyFeesEstimate ${asin} ${asOf}${mode === "SANDBOX" ? " (SANDBOX)" : ""}`,
    version: "productFees/v0", asOf, estimated: false, mode, details,
  };
}
