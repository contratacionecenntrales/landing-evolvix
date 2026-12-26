import { formEncode, HttpError, parseJson, query, type Clock, type Transport } from "@evolvix/marketplaces";

export const EBAY_API = "https://api.ebay.com";

/** One result of the Browse API `item_summary/search` (only the fields the catalog scanner reads). */
export interface EbayItemSummary {
  itemId: string;
  title?: string;
  price?: { value?: string; currency?: string };
  image?: { imageUrl?: string };
  itemWebUrl?: string;
  condition?: string;
  seller?: { username?: string; feedbackPercentage?: string; feedbackScore?: number };
  shippingOptions?: Array<{ shippingCost?: { value?: string; currency?: string } }>;
  itemLocation?: { country?: string };
  categories?: Array<{ categoryId?: string; categoryName?: string }>;
  buyingOptions?: string[];
}

/**
 * eBay Browse API (official, application token): `GET /buy/browse/v1/item_summary/search`.
 * Token = client-credentials grant with the public `api_scope`. Pages with `offset` up to `maxItems`.
 * The search does not expose sold quantities: demand on eBay is read elsewhere (the scanner says so).
 */
export class EbayBrowseClient {
  private cached: { token: string; expiresAt: number } | null = null;
  constructor(
    private readonly creds: { clientId: string; clientSecret: string },
    private readonly transport: Transport,
    private readonly clock: Clock,
    private readonly marketplaceId = "EBAY_US",
    private readonly base = EBAY_API,
  ) {}

  async token(): Promise<string> {
    const now = this.clock().getTime();
    if (this.cached && now < this.cached.expiresAt) return this.cached.token;
    const res = await this.transport({
      method: "POST",
      url: `${this.base}/identity/v1/oauth2/token`,
      headers: {
        authorization: `Basic ${Buffer.from(`${this.creds.clientId}:${this.creds.clientSecret}`).toString("base64")}`,
        "content-type": "application/x-www-form-urlencoded",
        accept: "application/json",
      },
      body: formEncode({ grant_type: "client_credentials", scope: "https://api.ebay.com/oauth/api_scope" }),
    });
    const body = parseJson<{ access_token?: string; expires_in?: number; error?: string; error_description?: string }>("eBay", res);
    if (res.status !== 200 || !body.access_token) throw new HttpError("eBay", res.status, body.error ?? "TOKEN_ERROR", body.error_description ?? "no se obtuvo access token");
    this.cached = { token: body.access_token, expiresAt: now + ((body.expires_in ?? 7200) - 60) * 1000 };
    return body.access_token;
  }

  async search(q: string, maxItems: number): Promise<{ total: number; items: EbayItemSummary[] }> {
    const out: EbayItemSummary[] = [];
    let total = 0;
    for (let offset = 0; offset < maxItems; offset += 50) {
      const limit = Math.min(50, maxItems - offset);
      const res = await this.transport({
        method: "GET",
        url: `${this.base}/buy/browse/v1/item_summary/search${query({ q, limit, offset, filter: "buyingOptions:{FIXED_PRICE},conditions:{NEW}" })}`,
        headers: { authorization: `Bearer ${await this.token()}`, "X-EBAY-C-MARKETPLACE-ID": this.marketplaceId, accept: "application/json" },
      });
      if (res.status >= 400) throw new HttpError("eBay", res.status, "HTTP_ERROR", res.body.slice(0, 200));
      const d = parseJson<{ total?: number; itemSummaries?: EbayItemSummary[] }>("eBay", res);
      total = d.total ?? 0;
      out.push(...(d.itemSummaries ?? []));
      if (!d.itemSummaries?.length || offset + limit >= total) break;
    }
    return { total, items: out };
  }
}
