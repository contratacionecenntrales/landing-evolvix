import { formEncode, HttpError, parseJson, type Clock, type Transport } from "../http.js";
import { LWA_TOKEN_URL } from "./endpoints.js";

export interface LwaCredentials {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}

interface LwaTokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  error?: string;
  error_description?: string;
}

/**
 * Login with Amazon: exchanges the seller's refresh token for a 1-hour access token
 * (grant_type=refresh_token) and caches it until 60 s before expiry.
 */
export class LwaTokenProvider {
  private cached: { token: string; expiresAt: number } | null = null;

  constructor(
    private readonly creds: LwaCredentials,
    private readonly transport: Transport,
    private readonly clock: Clock,
    private readonly url = LWA_TOKEN_URL,
  ) {}

  async token(): Promise<string> {
    const now = this.clock().getTime();
    if (this.cached && now < this.cached.expiresAt) return this.cached.token;
    const res = await this.transport({
      method: "POST",
      url: this.url,
      headers: { "content-type": "application/x-www-form-urlencoded;charset=UTF-8" },
      body: formEncode({
        grant_type: "refresh_token",
        refresh_token: this.creds.refreshToken,
        client_id: this.creds.clientId,
        client_secret: this.creds.clientSecret,
      }),
    });
    const body = parseJson<LwaTokenResponse>("LWA", res);
    if (res.status !== 200 || !body.access_token) {
      throw new HttpError("LWA", res.status, body.error ?? "TOKEN_ERROR", body.error_description ?? "no se obtuvo access token");
    }
    this.cached = { token: body.access_token, expiresAt: now + (body.expires_in - 60) * 1000 };
    return body.access_token;
  }
}
