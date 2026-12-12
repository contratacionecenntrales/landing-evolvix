import { formEncode, HttpError, parseJson, query, type Clock, type Transport } from "../http.js";

export const WALMART_API = "https://marketplace.walmartapis.com";

export interface WalmartCredentials { clientId: string; clientSecret: string }

export interface WalmartSearchItem {
  itemId: string;
  title?: string;
  brand?: string;
  price?: { amount: number; currencyUnit: string };
  customerRating?: string;
  reviewsCount?: number;
  offerCount?: number;
}

/**
 * Walmart Marketplace API: OAuth client-credentials token (`/v3/token`, 15 min), then
 * `WM_SEC.ACCESS_TOKEN` + `WM_SVC.NAME` + a correlation id on every call.
 * Walmart publishes no fee-estimate endpoint: fees come from the versioned rate cards.
 */
export class WalmartClient {
  calls = 0;
  private cached: { token: string; expiresAt: number } | null = null;

  constructor(
    private readonly creds: WalmartCredentials,
    private readonly transport: Transport,
    private readonly clock: Clock,
    private readonly correlationId: () => string,
    private readonly baseUrl = WALMART_API,
    private readonly serviceName = "Evolvix Commerce OS",
  ) {}

  async searchCatalog(q: string): Promise<WalmartSearchItem[]> {
    const d = await this.get<{ items?: WalmartSearchItem[] }>(`/v3/items/walmart/search${query({ query: q })}`);
    return d.items ?? [];
  }

  /** Client-credentials token (also the connection check of the Conexiones room). */
  async token(): Promise<string> {
    const now = this.clock().getTime();
    if (this.cached && now < this.cached.expiresAt) return this.cached.token;
    this.calls++;
    const res = await this.transport({
      method: "POST",
      url: `${this.baseUrl}/v3/token`,
      headers: {
        authorization: `Basic ${Buffer.from(`${this.creds.clientId}:${this.creds.clientSecret}`).toString("base64")}`,
        "content-type": "application/x-www-form-urlencoded",
        accept: "application/json",
        "WM_SVC.NAME": this.serviceName,
        "WM_QOS.CORRELATION_ID": this.correlationId(),
      },
      body: formEncode({ grant_type: "client_credentials" }),
    });
    const body = parseJson<{ access_token?: string; expires_in?: number; error?: string; error_description?: string }>("Walmart", res);
    if (res.status !== 200 || !body.access_token) {
      throw new HttpError("Walmart", res.status, body.error ?? "TOKEN_ERROR", body.error_description ?? "no se obtuvo access token");
    }
    this.cached = { token: body.access_token, expiresAt: now + ((body.expires_in ?? 900) - 60) * 1000 };
    return body.access_token;
  }

  private async get<T>(pathAndQuery: string): Promise<T> {
    const token = await this.token();
    this.calls++;
    const res = await this.transport({
      method: "GET",
      url: `${this.baseUrl}${pathAndQuery}`,
      headers: {
        "WM_SEC.ACCESS_TOKEN": token, "WM_SVC.NAME": this.serviceName, "WM_QOS.CORRELATION_ID": this.correlationId(),
        accept: "application/json",
      },
    });
    if (res.status >= 400) {
      let code = "HTTP_ERROR";
      let message = res.body.slice(0, 200);
      try {
        const e = (JSON.parse(res.body) as { errors?: Array<{ code: string; description?: string; info?: string }> }).errors?.[0];
        if (e) { code = e.code; message = e.description ?? e.info ?? message; }
      } catch { /* keep raw */ }
      throw new HttpError("Walmart", res.status, code, message);
    }
    return parseJson<T>("Walmart", res);
  }
}
