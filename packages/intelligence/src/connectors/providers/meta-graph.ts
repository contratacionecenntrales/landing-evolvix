import { HttpError, parseJson, query, type Transport } from "@evolvix/marketplaces";

export const META_GRAPH_API = "https://graph.facebook.com";

/** Fields of `ads_archive` available for every ad delivered in the EU (DSA transparency). */
export const ADS_ARCHIVE_FIELDS = [
  "id", "page_id", "page_name", "ad_creation_time", "ad_delivery_start_time", "ad_delivery_stop_time",
  "ad_creative_bodies", "ad_creative_link_titles", "ad_creative_link_captions", "ad_creative_link_descriptions",
  "ad_snapshot_url", "publisher_platforms", "languages", "eu_total_reach", "target_locations",
].join(",");

export interface AdsArchiveItem {
  id: string;
  page_id?: string;
  page_name?: string;
  ad_creation_time?: string;
  ad_delivery_start_time?: string;
  ad_delivery_stop_time?: string;
  ad_creative_bodies?: string[];
  ad_creative_link_titles?: string[];
  ad_creative_link_captions?: string[];
  ad_creative_link_descriptions?: string[];
  ad_snapshot_url?: string;
  publisher_platforms?: string[];
  languages?: string[];
  eu_total_reach?: number;
  target_locations?: Array<{ name: string; excluded?: boolean }>;
}

/**
 * Meta Ad Library API (`GET /{version}/ads_archive`). Commercial ads are only available for ads
 * delivered in the EU (`ad_type=ALL`); outside the EU the API covers political/issue ads only, so
 * US/UK commercial ads come through the scraper. Follows `paging.next` up to `maxPages`.
 */
export class MetaGraphClient {
  constructor(private readonly token: string, private readonly transport: Transport, private readonly version: string, private readonly base = META_GRAPH_API) {}

  async adsArchive(p: { searchTerms: string; countries: string[]; active?: boolean; limit?: number }, maxPages: number, onPage?: (n: number, items: number) => void): Promise<AdsArchiveItem[]> {
    let url: string | null = `${this.base}/${this.version}/ads_archive${query({
      search_terms: p.searchTerms, ad_reached_countries: JSON.stringify(p.countries), ad_type: "ALL",
      ad_active_status: p.active === false ? "ALL" : "ACTIVE", fields: ADS_ARCHIVE_FIELDS, limit: String(p.limit ?? 100),
    })}`;
    const out: AdsArchiveItem[] = [];
    for (let page = 1; url && page <= maxPages; page++) {
      const res = await this.transport({ method: "GET", url, headers: { authorization: `Bearer ${this.token}`, accept: "application/json" } });
      if (res.status >= 400) {
        let code = "HTTP_ERROR";
        let message = res.body.slice(0, 200);
        try { const e = (JSON.parse(res.body) as { error?: { type?: string; code?: number; message?: string } }).error; if (e) { code = `${e.type ?? "Error"}#${e.code ?? ""}`; message = e.message ?? message; } } catch { /* raw */ }
        throw new HttpError("Meta Graph", res.status, code, message);
      }
      const d = parseJson<{ data?: AdsArchiveItem[]; paging?: { next?: string } }>("Meta Graph", res);
      out.push(...(d.data ?? []));
      onPage?.(page, d.data?.length ?? 0);
      url = d.paging?.next ?? null;
    }
    return out;
  }
}
