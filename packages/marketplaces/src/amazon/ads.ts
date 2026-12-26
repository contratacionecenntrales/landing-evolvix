import { HttpError, parseJson, type HttpResponse, type Sleep, type Transport } from "../http.js";
import type { SpApiRegion } from "./endpoints.js";
import type { LwaTokenProvider } from "./lwa.js";

/** Amazon Ads API hosts (Sponsored Products reporting v3). FE is not used by Evolvix. */
export const ADS_API_ENDPOINTS: Record<SpApiRegion, string> = {
  NA: "https://advertising-api.amazon.com",
  EU: "https://advertising-api-eu.amazon.com",
};

/** Login with Amazon token endpoints for Ads refresh tokens (region of the advertiser's account). */
export const ADS_LWA_TOKEN_URLS: Record<SpApiRegion, string> = {
  NA: "https://api.amazon.com/auth/o2/token",
  EU: "https://api.amazon.co.uk/auth/o2/token",
};

export interface AdsProfile {
  profileId: number;
  countryCode: string;
  currencyCode: string;
  /** IANA time zone of the advertiser's account: report days are counted in it. */
  timezone: string;
  accountInfo: { marketplaceStringId: string; id: string; type: string; name?: string };
}

/** One row of the `spAdvertisedProduct` report (daily, grouped by advertiser): our ASIN's Sponsored Products figures. */
export interface AdvertisedProductRow {
  date: string;
  advertisedAsin: string;
  /** Spend, in the profile currency. */
  cost: number;
  /** Sales attributed to the ads within 7 days of the click (what Amazon uses for ACOS in Seller Central). */
  sales7d: number;
  purchases7d: number;
  unitsSoldClicks7d: number;
  clicks: number;
  impressions: number;
}

export type AdsReportStatus = "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED";

interface ReportResponse { reportId: string; status: AdsReportStatus; url?: string | null; failureReason?: string | null }

/** The report is still being generated: Amazon keeps it, and asking again for the same report returns the same id. */
export class AdsReportPendingError extends Error {
  constructor(readonly reportId: string, readonly status: AdsReportStatus) {
    super(`el informe de Amazon Ads ${reportId} sigue en preparación (${status})`);
    this.name = "AdsReportPendingError";
  }
}

export const SP_ADVERTISED_PRODUCT_COLUMNS = ["date", "advertisedAsin", "cost", "sales7d", "purchases7d", "unitsSoldClicks7d", "clicks", "impressions"] as const;

/**
 * Amazon Ads API client: LWA access token (`Authorization: Bearer`), the Ads app's client id
 * (`Amazon-Advertising-API-ClientId`) and, per call, the advertiser profile (`Amazon-Advertising-API-Scope`).
 * Operations used:
 *  - GET /v2/profiles → the seller profile of each marketplace
 *  - Reporting v3: POST /reporting/reports (spAdvertisedProduct, DAILY, GZIP_JSON) → GET /reporting/reports/{id}
 *    until COMPLETED → download the gzip file from its pre-signed URL (no Amazon headers there).
 * A duplicate request (HTTP 425) names the report already being generated: it is reused, never re-requested.
 */
export class AmazonAdsClient {
  calls = 0;
  private profilesCache: Promise<AdsProfile[]> | null = null;

  constructor(
    readonly region: SpApiRegion,
    private readonly clientId: string,
    private readonly tokens: LwaTokenProvider,
    private readonly transport: Transport,
    private readonly sleep: Sleep,
    private readonly endpoint = ADS_API_ENDPOINTS[region],
  ) {}

  profiles(): Promise<AdsProfile[]> {
    this.profilesCache ??= this.request("GET", "/v2/profiles").then((res) => {
      const body = parseJson<AdsProfile[]>("Amazon Ads", res);
      if (!Array.isArray(body)) throw new HttpError("Amazon Ads", res.status, "INVALID_PROFILES", "la lista de perfiles no es un array");
      return body;
    });
    this.profilesCache.catch(() => { this.profilesCache = null; });
    return this.profilesCache;
  }

  /** The seller (not vendor/agency) profile that advertises in this marketplace, or null when there is none. */
  async profileFor(marketplaceId: string): Promise<AdsProfile | null> {
    const all = await this.profiles();
    return all.find((p) => p.accountInfo?.marketplaceStringId === marketplaceId && p.accountInfo.type === "seller") ?? null;
  }

  /** Requests (or re-attaches to) a daily Sponsored Products report by advertised product, [startDate, endDate] inclusive. */
  async requestAdvertisedProductReport(profileId: number, startDate: string, endDate: string): Promise<string> {
    const res = await this.request("POST", "/reporting/reports", profileId, {
      name: `evolvix-sp-advertised-${startDate}-${endDate}`,
      startDate, endDate,
      configuration: {
        adProduct: "SPONSORED_PRODUCTS", groupBy: ["advertiser"], columns: [...SP_ADVERTISED_PRODUCT_COLUMNS],
        reportTypeId: "spAdvertisedProduct", timeUnit: "DAILY", format: "GZIP_JSON",
      },
    }, "application/vnd.createasyncreportrequest.v3+json");
    if (res.status === 425) {
      // "The Request is a duplicate of : <reportId>"
      const detail = res.body.match(/duplicate of\s*:?\s*([0-9a-f-]{36})/i);
      if (detail) return detail[1]!;
    }
    const body = parseJson<ReportResponse>("Amazon Ads", res);
    if (!body.reportId) throw new HttpError("Amazon Ads", res.status, "NO_REPORT_ID", res.body.slice(0, 200));
    return body.reportId;
  }

  async reportStatus(profileId: number, reportId: string): Promise<ReportResponse> {
    const res = await this.request("GET", `/reporting/reports/${encodeURIComponent(reportId)}`, profileId);
    return parseJson<ReportResponse>("Amazon Ads", res);
  }

  /**
   * Request → poll → download. Polls at most `maxPolls` times `pollMs` apart; if the report is still being made it
   * throws AdsReportPendingError (the next reading re-attaches to the same report through the duplicate answer).
   */
  async advertisedProductReport(profileId: number, startDate: string, endDate: string, poll: { maxPolls: number; pollMs: number }): Promise<AdvertisedProductRow[]> {
    const reportId = await this.requestAdvertisedProductReport(profileId, startDate, endDate);
    let status: ReportResponse = { reportId, status: "PENDING" };
    for (let i = 0; i < poll.maxPolls; i++) {
      status = await this.reportStatus(profileId, reportId);
      if (status.status === "COMPLETED" || status.status === "FAILED") break;
      if (i < poll.maxPolls - 1) await this.sleep(poll.pollMs);
    }
    if (status.status === "FAILED") throw new HttpError("Amazon Ads", 200, "REPORT_FAILED", status.failureReason ?? `informe ${reportId} fallido`);
    if (status.status !== "COMPLETED") throw new AdsReportPendingError(reportId, status.status);
    if (!status.url) throw new HttpError("Amazon Ads", 200, "NO_URL", `informe ${reportId} completado sin URL de descarga`);
    this.calls++;
    // Pre-signed S3 URL: no Amazon headers (an Authorization header would invalidate the signature).
    const file = await this.transport({ method: "GET", url: status.url, headers: {}, decode: "gzip" });
    if (file.status !== 200) throw new HttpError("Amazon Ads", file.status, "DOWNLOAD", `descarga del informe ${reportId}`);
    const rows = parseJson<AdvertisedProductRow[]>("Amazon Ads", file);
    if (!Array.isArray(rows)) throw new HttpError("Amazon Ads", 200, "INVALID_REPORT", "el informe no es un array de filas");
    return rows;
  }

  private async request(method: "GET" | "POST", path: string, profileId?: number, body?: unknown, contentType = "application/json"): Promise<HttpResponse> {
    this.calls++;
    const headers: Record<string, string> = {
      authorization: `Bearer ${await this.tokens.token()}`,
      "amazon-advertising-api-clientid": this.clientId,
      accept: "application/json",
      ...(profileId !== undefined ? { "amazon-advertising-api-scope": String(profileId) } : {}),
      ...(body !== undefined ? { "content-type": contentType } : {}),
    };
    const res = await this.transport({ method, url: `${this.endpoint}${path}`, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
    if (res.status >= 400 && res.status !== 425) {
      let code = "HTTP_ERROR";
      let message = res.body.slice(0, 200);
      try { const b = JSON.parse(res.body) as { code?: string; details?: string; detail?: string; message?: string }; code = b.code ?? code; message = b.details ?? b.detail ?? b.message ?? message; } catch { /* keep raw */ }
      throw new HttpError("Amazon Ads", res.status, code, message);
    }
    return res;
  }
}
