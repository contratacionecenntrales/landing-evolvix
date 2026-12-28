import { HttpError, parseJson, query, type Transport } from "@evolvix/marketplaces";

export const ETSY_API = "https://openapi.etsy.com";

/** One active listing of the Open API v3 (only the fields the catalog scanner reads). */
export interface EtsyListing {
  listing_id: number;
  title?: string;
  price?: { amount?: number; divisor?: number; currency_code?: string };
  url?: string;
  shop_id?: number;
  quantity?: number;
  num_favorers?: number;
  is_customizable?: boolean;
  is_personalizable?: boolean;
  who_made?: string;
  tags?: string[];
  taxonomy_id?: number;
  images?: Array<{ url_570xN?: string; url_fullxfull?: string }>;
}

/**
 * Etsy Open API v3 (official): `GET /v3/application/listings/active` with the app key in `x-api-key`.
 * Public listings only (no OAuth needed). Pages with `offset` (100 per page) up to `maxItems`.
 */
export class EtsyClient {
  constructor(private readonly apiKey: string, private readonly transport: Transport, private readonly base = ETSY_API) {}

  async search(keywords: string, maxItems: number): Promise<{ total: number; items: EtsyListing[] }> {
    const out: EtsyListing[] = [];
    let total = 0;
    for (let offset = 0; offset < maxItems; offset += 100) {
      const limit = Math.min(100, maxItems - offset);
      const res = await this.transport({
        method: "GET",
        url: `${this.base}/v3/application/listings/active${query({ keywords, limit, offset, sort_on: "score", includes: "Images" })}`,
        headers: { "x-api-key": this.apiKey, accept: "application/json" },
      });
      if (res.status >= 400) throw new HttpError("Etsy", res.status, "HTTP_ERROR", res.body.slice(0, 200));
      const d = parseJson<{ count?: number; results?: EtsyListing[] }>("Etsy", res);
      total = d.count ?? 0;
      out.push(...(d.results ?? []));
      if (!d.results?.length || offset + limit >= total) break;
    }
    return { total, items: out };
  }
}
