import { HttpError, parseJson, query, type HttpResponse, type Transport } from "../http.js";
import { SP_API_ENDPOINTS, type SpApiRegion } from "./endpoints.js";
import type { LwaTokenProvider } from "./lwa.js";

// ─── Response shapes (only the fields we read) ────────────────────────────────
export interface Money { CurrencyCode: string; Amount: number }

export interface CatalogItem {
  asin: string;
  summaries?: Array<{ marketplaceId: string; brand?: string; itemName?: string }>;
  salesRanks?: Array<{
    marketplaceId: string;
    classificationRanks?: Array<{ classificationId: string; title: string; rank: number }>;
    displayGroupRanks?: Array<{ websiteDisplayGroup: string; title: string; rank: number }>;
  }>;
  images?: Array<{
    marketplaceId: string;
    images?: Array<{ variant: string; link: string; height: number; width: number }>;
  }>;
}

export interface ItemOffersPayload {
  ASIN: string;
  status: string;
  Summary: {
    TotalOfferCount: number;
    LowestPrices?: Array<{ condition: string; fulfillmentChannel: string; LandedPrice?: Money; ListingPrice: Money }>;
    BuyBoxPrices?: Array<{ condition: string; LandedPrice?: Money; ListingPrice: Money }>;
    SalesRankings?: Array<{ ProductCategoryId: string; Rank: number }>;
  };
  Offers: Array<{
    SellerId?: string;
    SubCondition: string;
    ListingPrice: Money;
    Shipping?: Money;
    IsBuyBoxWinner?: boolean;
    IsFulfilledByAmazon?: boolean;
  }>;
}

export interface FeeDetailRaw {
  FeeType: string;
  FeeAmount: Money;
  FinalFee: Money;
  FeePromotion?: Money;
  IncludedFeeDetailList?: FeeDetailRaw[];
}

export interface FeesEstimateResult {
  Status: "Success" | "ClientError" | "ServiceError";
  FeesEstimateIdentifier?: { MarketplaceId: string; IdValue: string; SellerInputIdentifier?: string };
  FeesEstimate?: { TimeOfFeesEstimation: string; TotalFeesEstimate?: Money; FeeDetailList?: FeeDetailRaw[] };
  Error?: { Type: string; Code: string; Message: string } | null;
}

/** Sales API v1 getOrderMetrics, one interval (granularity Total). Amounts come as decimal strings. */
export interface OrderMetricsInterval {
  interval: string;
  unitCount: number;
  orderItemCount: number;
  orderCount: number;
  averageUnitPrice: { amount: string | number; currencyCode: string };
  totalSales: { amount: string | number; currencyCode: string };
}

/** "GMT-08:00" → "-08:00" for a time zone at an instant (Intl, no tz database of our own). */
function zoneOffset(at: Date, timeZone: string): string {
  const name = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" }).formatToParts(at).find((p) => p.type === "timeZoneName")?.value ?? "GMT";
  const m = name.match(/GMT([+-]\d{2}:\d{2})/);
  return m ? m[1]! : "+00:00";
}

/** Local midnight of a calendar day in a time zone, ISO 8601 with its offset (e.g. 2026-09-01T00:00:00-07:00). */
/** Mejora 6 · FBA Inventory API v1 summary of one SKU (details=true). */
export interface InventorySummary {
  asin?: string;
  fnSku?: string;
  sellerSku?: string;
  condition?: string;
  inventoryDetails?: {
    fulfillableQuantity?: number;
    inboundWorkingQuantity?: number;
    inboundShippedQuantity?: number;
    inboundReceivingQuantity?: number;
    reservedQuantity?: { totalReservedQuantity?: number };
    unfulfillableQuantity?: { totalUnfulfillableQuantity?: number };
  };
  totalQuantity?: number;
}

export function zonedMidnight(day: string, timeZone: string): string {
  // the offset at local midnight ≈ the offset at UTC midnight + 12 h (never straddles a DST change at midnight)
  return `${day}T00:00:00${zoneOffset(new Date(`${day}T12:00:00Z`), timeZone)}`;
}

/** ISO 8601 without milliseconds, as the Sales API documents its intervals. */
const isoSecond = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, "Z");

interface SpApiErrorBody { errors?: Array<{ code: string; message: string }> }

/**
 * Amazon Selling Partner API client (LWA access token in `x-amz-access-token`; SP-API no longer
 * requires AWS SigV4). Operations used:
 *  - Catalog Items 2022-04-01 getCatalogItem / searchCatalogItems → title, brand, sales ranks, images
 *  - Product Pricing v0 getItemOffers → Buy Box, lowest price, offer count, Amazon Retail
 *  - Product Fees v0 getMyFeesEstimateForASIN → real referral + FBA fees at our price
 *  - Sales v1 getOrderMetrics → units, orders and sales of our ASIN over an interval (F11: launch results)
 */
export class SpApiClient {
  calls = 0;

  constructor(
    private readonly region: SpApiRegion,
    private readonly tokens: LwaTokenProvider,
    private readonly transport: Transport,
    private readonly endpoint = SP_API_ENDPOINTS[region],
    private readonly userAgent = "EvolvixCommerceOS/0.5 (Language=TypeScript)",
  ) {}

  async getCatalogItem(asin: string, marketplaceId: string): Promise<CatalogItem> {
    const res = await this.request("GET", `/catalog/2022-04-01/items/${encodeURIComponent(asin)}${query({
      marketplaceIds: marketplaceId, includedData: "summaries,salesRanks,images",
    })}`);
    return parseJson<CatalogItem>("SP-API", res);
  }

  /** Catalog Items 2022-04-01 searchCatalogItems: keyword search in one marketplace (summaries, ranks, images). */
  async searchCatalogItems(keywords: string, marketplaceId: string, pageSize = 10): Promise<{ numberOfResults: number; items: CatalogItem[] }> {
    const res = await this.request("GET", `/catalog/2022-04-01/items${query({
      keywords, marketplaceIds: marketplaceId, includedData: "summaries,salesRanks,images", pageSize: String(pageSize),
    })}`);
    const d = parseJson<{ numberOfResults?: number; items?: CatalogItem[] }>("SP-API", res);
    return { numberOfResults: d.numberOfResults ?? d.items?.length ?? 0, items: d.items ?? [] };
  }

  async getItemOffers(asin: string, marketplaceId: string): Promise<ItemOffersPayload> {
    const res = await this.request("GET", `/products/pricing/v0/items/${encodeURIComponent(asin)}/offers${query({
      MarketplaceId: marketplaceId, ItemCondition: "New",
    })}`);
    return parseJson<{ payload: ItemOffersPayload }>("SP-API", res).payload;
  }

  async getMyFeesEstimateForAsin(
    asin: string, marketplaceId: string, price: Money, opts: { fba: boolean; identifier: string },
  ): Promise<FeesEstimateResult> {
    const body = {
      FeesEstimateRequest: {
        MarketplaceId: marketplaceId,
        IsAmazonFulfilled: opts.fba,
        PriceToEstimateFees: { ListingPrice: price, Shipping: { CurrencyCode: price.CurrencyCode, Amount: 0 } },
        Identifier: opts.identifier,
      },
    };
    const res = await this.request("POST", `/products/fees/v0/items/${encodeURIComponent(asin)}/feesEstimate`, JSON.stringify(body));
    const result = parseJson<{ payload: { FeesEstimateResult: FeesEstimateResult } }>("SP-API", res).payload.FeesEstimateResult;
    if (result.Status !== "Success") {
      throw new HttpError("SP-API", res.status, result.Error?.Code ?? result.Status, result.Error?.Message ?? "fees estimate failed");
    }
    return result;
  }

  /**
   * Sales API v1 getOrderMetrics for one ASIN over [from, to), granularity Total: the seller's own orders
   * (units, orders, total sales in the marketplace currency; EU/UK sales include VAT, as the buyer paid).
   */
  async getOrderMetrics(asin: string, marketplaceId: string, from: Date, to: Date): Promise<OrderMetricsInterval> {
    const res = await this.request("GET", `/sales/v1/orderMetrics${query({
      marketplaceIds: marketplaceId, interval: `${isoSecond(from)}--${isoSecond(to)}`, granularity: "Total", asin,
    })}`);
    const row = parseJson<{ payload?: OrderMetricsInterval[] }>("SP-API", res).payload?.[0];
    if (!row) throw new HttpError("SP-API", res.status, "EMPTY", `getOrderMetrics sin intervalo para ${asin}`);
    return row;
  }

  /**
   * Sales API v1 getOrderMetrics by day, [firstDay, lastDay] inclusive, days in `timeZone` (the advertiser's, so
   * they line up with the Amazon Ads report days). One interval per day.
   */
  async getDailyOrderMetrics(asin: string, marketplaceId: string, firstDay: string, lastDay: string, timeZone: string): Promise<OrderMetricsInterval[]> {
    const next = new Date(Date.parse(`${lastDay}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    const res = await this.request("GET", `/sales/v1/orderMetrics${query({
      marketplaceIds: marketplaceId, interval: `${zonedMidnight(firstDay, timeZone)}--${zonedMidnight(next, timeZone)}`,
      granularity: "Day", granularityTimeZone: timeZone, asin,
    })}`);
    return parseJson<{ payload?: OrderMetricsInterval[] }>("SP-API", res).payload ?? [];
  }

  /**
   * Mejora 6 · FBA Inventory API v1 getInventorySummaries, one page (details=true, marketplace granularity): every
   * FBA SKU of the seller with fulfillable, inbound, reserved and unfulfillable quantities. The caller walks the pages.
   */
  async getInventorySummaries(marketplaceId: string, nextToken?: string | null): Promise<{ summaries: InventorySummary[]; nextToken: string | null }> {
    const res = await this.request("GET", `/fba/inventory/v1/summaries${query({
      details: "true", granularityType: "Marketplace", granularityId: marketplaceId, marketplaceIds: marketplaceId,
      ...(nextToken ? { nextToken } : {}),
    })}`);
    const body = parseJson<{ payload?: { inventorySummaries?: InventorySummary[] }; pagination?: { nextToken?: string } }>("SP-API", res);
    return { summaries: body.payload?.inventorySummaries ?? [], nextToken: body.pagination?.nextToken ?? null };
  }

  private async request(method: "GET" | "POST", pathAndQuery: string, body?: string): Promise<HttpResponse> {
    this.calls++;
    const res = await this.transport({
      method,
      url: `${this.endpoint}${pathAndQuery}`,
      headers: {
        "x-amz-access-token": await this.tokens.token(),
        "user-agent": this.userAgent,
        accept: "application/json",
        ...(body ? { "content-type": "application/json" } : {}),
      },
      ...(body ? { body } : {}),
    });
    if (res.status >= 400) {
      let code = "HTTP_ERROR";
      let message = res.body.slice(0, 200);
      try {
        const e = (JSON.parse(res.body) as SpApiErrorBody).errors?.[0];
        if (e) { code = e.code; message = e.message; }
      } catch { /* keep raw */ }
      throw new HttpError("SP-API", res.status, code, message);
    }
    return res;
  }
}
