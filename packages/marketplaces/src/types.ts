import type { Dimensions, MarketplaceId } from "@evolvix/gatekeeper";

export type ConnectorMode = "LIVE" | "SANDBOX";
export type ConnectorChannel = "AMAZON" | "TIKTOK" | "WALMART";
export type ObservationSource = "AMAZON_SPAPI" | "TIKTOK_SHOP_API" | "WALMART_API";

/** A product × marketplace listing to synchronise (from `MarketListing`). */
export interface ListingRef {
  listingId: string;
  productId: string;
  productName: string;
  marketplace: MarketplaceId;
  /** ASIN (own or the reference competitor) · TikTok product id · Walmart item id. */
  externalId: string;
  /** Our planned/actual selling price — fees are estimated at this price. */
  sellingPrice: number;
  categoryPath: string;
  dimensions: Dimensions;
}

/** What the marketplace says about the listing right now. Only fields the API really returns. */
export interface MarketObservation {
  marketplace: MarketplaceId;
  externalId: string;
  observedAt: string;
  source: ObservationSource;
  mode: ConnectorMode;
  currency: string;
  title?: string;
  brand?: string;
  /** Buy Box (Amazon) / own listing (TikTok) / item (Walmart) price. */
  price?: number;
  /** Lowest new offer (landed). */
  lowestPrice?: number;
  bsr?: number;
  bsrCategory?: string;
  offerCount?: number;
  /** Amazon Retail is among the offers. */
  amazonRetailOffer?: boolean;
  rating?: number;
  reviews?: number;
  status?: string;
}

export type FeeSourceKind = "SP_API_FEES_ESTIMATE" | "TIKTOK_SETTLEMENTS" | "TIKTOK_RATE_CARD" | "WALMART_RATE_CARD";

export interface FeeDetail {
  type: string;
  amount: number;
}

/** Per-unit marketplace fees at a given price, with provenance. */
export interface FeeQuote {
  marketplace: MarketplaceId;
  externalId: string;
  price: number;
  currency: string;
  referralFee: number;
  /** referralFee / price — what the Gatekeeper consumes. */
  referralRate: number;
  /** Null when the source does not cover fulfilment (e.g. TikTok FBT): the input value stays. */
  fulfillmentFee: number | null;
  /** Closing / per-item fees (Amazon media, individual plan). */
  otherFees: number;
  totalFees: number;
  source: FeeSourceKind;
  /** Human-readable provenance, stored in the evaluation's assumptions. */
  sourceLabel: string;
  /** Rate-card version or API operation. */
  version: string;
  asOf: string;
  /** True for rate cards and derived values; false for a marketplace-computed estimate or settlements. */
  estimated: boolean;
  mode: ConnectorMode;
  details: FeeDetail[];
}

export interface SyncStepError {
  step: string;
  message: string;
}

export interface ListingSync {
  listing: ListingRef;
  mode: ConnectorMode;
  observation: MarketObservation | null;
  fees: FeeQuote | null;
  errors: SyncStepError[];
  /** API calls made (method + path), for the sync trace. */
  calls: number;
}
