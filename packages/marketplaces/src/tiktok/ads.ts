import { HttpError, parseJson, query, type Transport } from "../http.js";

/**
 * Mejora 7 · TikTok API for Business (Marketing API v1.3): the advertiser's currency and time zone and the daily
 * spend of its campaigns (integrated BASIC report, campaign level). Authenticated with the long-lived advertiser
 * access token in the `Access-Token` header; read-only.
 */
export const TIKTOK_ADS_ENDPOINT = "https://business-api.tiktok.com";

export interface TikTokAdvertiser {
  advertiser_id: string;
  currency: string;
  /** Time zone of the account: report days are counted in it. */
  timezone: string;
  name?: string;
}

/** One row of the campaign × day report. Metrics come as strings in the API. */
export interface TikTokCampaignDayRow {
  campaignId: string;
  campaignName: string;
  day: string;
  spend: number;
  /** Gross value of TikTok Shop purchases attributed to the campaign (onsite shopping). */
  attributedValue: number;
  attributedOrders: number;
  clicks: number;
  impressions: number;
}

interface Envelope<T> { code: number; message: string; request_id?: string; data?: T }
interface RawRow { dimensions: { campaign_id: string; stat_time_day: string }; metrics: Record<string, string | number | null | undefined> }

const num = (v: unknown) => { const n = typeof v === "number" ? v : Number(v); return Number.isFinite(n) ? n : 0; };

export class TikTokAdsClient {
  calls = 0;

  constructor(
    private readonly creds: { accessToken: string; advertiserId: string },
    private readonly transport: Transport,
    private readonly endpoint = TIKTOK_ADS_ENDPOINT,
  ) {}

  get advertiserId(): string { return this.creds.advertiserId; }

  async advertiser(): Promise<TikTokAdvertiser> {
    const data = await this.get<{ list?: TikTokAdvertiser[] }>("/open_api/v1.3/advertiser/info/", {
      advertiser_ids: JSON.stringify([this.creds.advertiserId]), fields: JSON.stringify(["advertiser_id", "name", "currency", "timezone"]),
    });
    const a = data.list?.[0];
    if (!a) throw new HttpError("TikTok Ads", 200, "NO_ADVERTISER", `el anunciante ${this.creds.advertiserId} no está autorizado para este token`);
    return a;
  }

  /** Campaign × day spend and attributed shop purchases over [startDay, endDay] (≤ 30 days per call in the API), every page. */
  async campaignDays(startDay: string, endDay: string): Promise<TikTokCampaignDayRow[]> {
    const out: TikTokCampaignDayRow[] = [];
    for (let page = 1; ; page++) {
      const data = await this.get<{ list?: RawRow[]; page_info?: { page: number; total_page: number } }>("/open_api/v1.3/report/integrated/get/", {
        advertiser_id: this.creds.advertiserId, report_type: "BASIC", data_level: "AUCTION_CAMPAIGN",
        dimensions: JSON.stringify(["campaign_id", "stat_time_day"]),
        metrics: JSON.stringify(["campaign_name", "spend", "total_onsite_shopping_value", "onsite_shopping", "clicks", "impressions"]),
        start_date: startDay, end_date: endDay, page: String(page), page_size: "1000",
      });
      for (const r of data.list ?? []) {
        out.push({
          campaignId: String(r.dimensions.campaign_id), campaignName: String(r.metrics.campaign_name ?? ""), day: String(r.dimensions.stat_time_day).slice(0, 10),
          spend: num(r.metrics.spend), attributedValue: num(r.metrics.total_onsite_shopping_value), attributedOrders: num(r.metrics.onsite_shopping),
          clicks: num(r.metrics.clicks), impressions: num(r.metrics.impressions),
        });
      }
      if (!data.page_info || page >= data.page_info.total_page) return out;
    }
  }

  private async get<T>(path: string, q: Record<string, string>): Promise<T> {
    this.calls++;
    const res = await this.transport({ method: "GET", url: `${this.endpoint}${path}${query(q)}`, headers: { "Access-Token": this.creds.accessToken, accept: "application/json" } });
    if (res.status >= 400) throw new HttpError("TikTok Ads", res.status, "HTTP_ERROR", res.body.slice(0, 200));
    const body = parseJson<Envelope<T>>("TikTok Ads", res);
    // the Marketing API answers 200 with a non-zero code on errors (expired token, missing permission…)
    if (body.code !== 0) throw new HttpError("TikTok Ads", res.status, String(body.code), body.message);
    return body.data ?? ({} as T);
  }
}
