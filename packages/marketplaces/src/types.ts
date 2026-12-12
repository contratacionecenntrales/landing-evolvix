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
  /** Catalog images of the marketplace (Amazon: MAIN first, then PT01…). */
  images?: ProductImage[];
}

export interface ProductImage {
  /** MAIN · PT01…PT08 · SWCH (Amazon image variants). */
  variant: string;
  url: string;
  width: number;
  height: number;
}

/** Presence of an ASIN in one Amazon marketplace, for the cross-market study. */
export type AmazonPresence = "LISTED" | "NOT_LISTED" | "ERROR" | "UNCONFIGURED";

/** What one Amazon marketplace says about an ASIN: catalog + offers, and fees at the market price. */
export interface AmazonMarketView {
  marketplace: MarketplaceId;
  asin: string;
  presence: AmazonPresence;
  mode: ConnectorMode | "UNCONFIGURED";
  observation: MarketObservation | null;
  /** Fees estimated at the Buy Box (or lowest offer) price of that marketplace. */
  fees: FeeQuote | null;
  /** Price the fees were estimated at, in local currency. */
  feePrice: number | null;
  errors: SyncStepError[];
  calls: number;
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

/** F11 · what a launched product sold, read from the marketplace (never typed). */
export type SalesSource = "SP_API_SALES" | "TIKTOK_SETTLEMENTS";

export interface LaunchSalesRef {
  marketplace: MarketplaceId;
  /** Own ASIN (Amazon) · own TikTok product id. */
  externalId: string;
  from: Date;
  to: Date;
}

export interface LaunchSales {
  marketplace: MarketplaceId;
  externalId: string;
  mode: ConnectorMode | "UNCONFIGURED";
  /** Null when the channel has no sales connector (Walmart) or is not configured. */
  source: SalesSource | null;
  from: string;
  to: string;
  units: number | null;
  orders: number | null;
  /** What buyers paid, in the marketplace currency (EU/UK: VAT included). */
  grossRevenue: number | null;
  currency: string;
  /** Real fees at the real average price: SP-API estimate (Amazon) or effective settlement rates (TikTok). */
  fees: FeeQuote | null;
  /** Affiliate commissions actually settled (TikTok), total over the window. */
  affiliateCost: number | null;
  /** The walk stopped at a policy cap: the figures cover only part of the window. */
  truncated: boolean;
  /** F11·E2 · Amazon Ads (Sponsored Products) over the most recent days; null where the channel has no ads connector (TikTok, Walmart). */
  advertising: LaunchAdvertising | null;
  /** Mejora 6 · FBA stock of the ASIN (Amazon); UNSUPPORTED where the channel has no stock connector yet. */
  inventory: LaunchInventory | null;
  errors: SyncStepError[];
  calls: number;
}

/**
 * READ: figures available · PENDING: Amazon is still generating the report (the next reading picks it up) ·
 * NO_PROFILE: the account has no advertiser profile in that marketplace · UNCONFIGURED: LIVE without Ads keys ·
 * NOT_AVAILABLE: no complete day of ads yet · FAILED: the API answered with an error.
 */
export type AdvertisingStatus = "READ" | "PENDING" | "NO_PROFILE" | "UNCONFIGURED" | "NOT_AVAILABLE" | "FAILED";

/**
 * Mejora 6 · Stock of a launched product as the marketplace holds it. Quantities summed over every SKU of the ASIN
 * (new condition and any other); null when nothing was read.
 */
export interface LaunchInventory {
  status: "READ" | "NOT_FOUND" | "FAILED" | "UNSUPPORTED" | "UNCONFIGURED";
  source: "SP_API_FBA_INVENTORY" | null;
  fulfillable: number | null;
  /** Shipments to Amazon not yet available: working + shipped + receiving. */
  inbound: number | null;
  reserved: number | null;
  unfulfillable: number | null;
  skus: number;
  truncated: boolean;
  detail: string | null;
}

export interface LaunchAdvertising {
  status: AdvertisingStatus;
  mode: ConnectorMode | "UNCONFIGURED";
  source: "AMAZON_ADS_SPONSORED_PRODUCTS" | "TIKTOK_ADS_CAMPAIGNS" | null;
  /** Days of the window (advertiser's time zone), inclusive; null when nothing was read. */
  from: string | null;
  to: string | null;
  days: number;
  timeZone: string | null;
  /** The window starts on the launch day: the figures are the whole launch, not only its last days. */
  coversLaunch: boolean;
  /** Sponsored Products spend (without VAT), in the marketplace currency. */
  spend: number | null;
  /** Sales attributed within 7 days of a click (Amazon's ACOS base; EU/UK with VAT, as buyers paid). */
  attributedSales: number | null;
  adOrders: number | null;
  adUnits: number | null;
  clicks: number | null;
  impressions: number | null;
  /** Everything the ASIN sold in the same days (Sales API, daily, advertiser's time zone): the TACoS base. */
  windowUnits: number | null;
  windowGrossRevenue: number | null;
  detail: string | null;
  calls: number;
}

/**
 * F12 · a raw, read-only sample of what a connector really returns, for the go-live check (field names and
 * shapes are verified on it). `configured: false` = no credentials in this mode (nothing was called).
 */
export interface RawSample<T> {
  mode: ConnectorMode | "UNCONFIGURED";
  configured: boolean;
  data: T | null;
  error: string | null;
  /** Why it could not be sampled without it being an error (no profile, report pending…). */
  note: string | null;
  calls: number;
}
