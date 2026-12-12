import { HttpError, parseJson, query, type Clock, type Transport } from "../http.js";
import { signTikTok } from "./sign.js";

export const TIKTOK_SHOP_API = "https://open-api.tiktokglobalshop.com";

export const TIKTOK_AUTH_API = "https://auth.tiktok-shops.com";

export interface TikTokCredentials {
  appKey: string;
  appSecret: string;
  /** A current access token, or a refresh token to obtain one (access tokens last ~7 days). */
  accessToken?: string;
  refreshToken?: string;
  /** Shop cipher from Get Authorized Shops; resolved on first use when absent. */
  shopCipher?: string;
}

/** Access token: the configured one, or exchanged from the refresh token and renewed before expiry. */
export class TikTokTokenProvider {
  private cached: { token: string; expiresAt: number } | null = null;

  constructor(
    private readonly creds: TikTokCredentials,
    private readonly transport: Transport,
    private readonly clock: Clock,
    private readonly authUrl = TIKTOK_AUTH_API,
  ) {}

  async token(): Promise<string> {
    const now = this.clock().getTime();
    if (this.cached && now < this.cached.expiresAt) return this.cached.token;
    if (!this.creds.refreshToken) {
      if (!this.creds.accessToken) throw new HttpError("TikTok Shop", 401, "NO_TOKEN", "falta TIKTOK_SHOP_ACCESS_TOKEN o TIKTOK_SHOP_REFRESH_TOKEN");
      return this.creds.accessToken;
    }
    const res = await this.transport({
      method: "GET",
      url: `${this.authUrl}/api/v2/token/refresh${query({
        app_key: this.creds.appKey, app_secret: this.creds.appSecret, refresh_token: this.creds.refreshToken, grant_type: "refresh_token",
      })}`,
      headers: { accept: "application/json" },
    });
    const env = parseJson<Envelope<{ access_token: string; access_token_expire_in: number }>>("TikTok Shop auth", res);
    if (res.status >= 400 || env.code !== 0 || !env.data?.access_token) {
      throw new HttpError("TikTok Shop auth", res.status, String(env.code), env.message);
    }
    // access_token_expire_in is a unix timestamp (seconds); renew 10 minutes early.
    this.cached = { token: env.data.access_token, expiresAt: env.data.access_token_expire_in * 1000 - 600_000 };
    return env.data.access_token;
  }
}

interface Envelope<T> { code: number; message: string; request_id?: string; data?: T }

export interface TikTokShop { id: string; name: string; region: string; cipher: string; code?: string }

export interface TikTokProduct {
  id: string;
  title: string;
  status: string;
  skus: Array<{ id: string; seller_sku?: string; price: { currency: string; sale_price?: string; tax_exclusive_price?: string } }>;
}

export interface TikTokStatement { id: string; statement_time: number; currency: string; settlement_amount: string }

export interface TikTokSkuTransaction {
  product_id: string;
  sku_id: string;
  quantity?: number;
  revenue_amount: string;
  /** Fees come back negative ("-1.99"). Names as in the Finance 202309 order statement. */
  referral_fee_amount?: string;
  transaction_fee_amount?: string;
  affiliate_commission_amount?: string;
  fbt_fulfillment_fee_amount?: string;
}

export interface TikTokOrderStatement {
  order_id: string;
  currency: string;
  sku_statement_transactions: TikTokSkuTransaction[];
}

/**
 * TikTok Shop Partner API (version 202309). Every call carries app_key, timestamp, shop_cipher
 * and an HMAC-SHA256 `sign`; the access token goes in `x-tts-access-token`.
 */
export class TikTokShopClient {
  calls = 0;
  private cipher: string | undefined;

  constructor(
    private readonly creds: TikTokCredentials,
    private readonly tokens: TikTokTokenProvider,
    private readonly transport: Transport,
    private readonly clock: Clock,
    private readonly baseUrl = TIKTOK_SHOP_API,
  ) {
    this.cipher = creds.shopCipher;
  }

  async authorizedShops(): Promise<TikTokShop[]> {
    return (await this.call<{ shops: TikTokShop[] }>("GET", "/authorization/202309/shops", {}, undefined, false)).shops;
  }

  async getProduct(productId: string): Promise<TikTokProduct> {
    return this.call<TikTokProduct>("GET", `/product/202309/products/${encodeURIComponent(productId)}`, {});
  }

  async statements(fromUnix: number, toUnix: number, pageSize = 20): Promise<TikTokStatement[]> {
    return (await this.statementsPage(fromUnix, toUnix, undefined, pageSize)).statements;
  }

  /** One page of statements; `nextPageToken` is null on the last page. */
  async statementsPage(fromUnix: number, toUnix: number, pageToken?: string, pageSize = 20): Promise<{ statements: TikTokStatement[]; nextPageToken: string | null }> {
    const d = await this.call<{ statements: TikTokStatement[]; next_page_token?: string }>("GET", "/finance/202309/statements", {
      statement_time_ge: String(fromUnix), statement_time_lt: String(toUnix), page_size: String(pageSize), sort_field: "statement_time",
      ...(pageToken ? { page_token: pageToken } : {}),
    });
    return { statements: d.statements, nextPageToken: d.next_page_token || null };
  }

  async statementOrderIds(statementId: string, pageSize = 50): Promise<string[]> {
    return (await this.statementOrderIdsPage(statementId, undefined, pageSize)).orderIds;
  }

  async statementOrderIdsPage(statementId: string, pageToken?: string, pageSize = 50): Promise<{ orderIds: string[]; nextPageToken: string | null }> {
    const d = await this.call<{ statement_transactions: Array<{ order_id?: string; type?: string }>; next_page_token?: string }>(
      "GET", `/finance/202309/statements/${encodeURIComponent(statementId)}/statement_transactions`,
      { page_size: String(pageSize), sort_field: "order_create_time", ...(pageToken ? { page_token: pageToken } : {}) },
    );
    return {
      orderIds: d.statement_transactions.filter((t) => t.order_id && (t.type ?? "ORDER") === "ORDER").map((t) => t.order_id!),
      nextPageToken: d.next_page_token || null,
    };
  }

  async orderStatement(orderId: string): Promise<TikTokOrderStatement> {
    const d = await this.call<{ statement_transactions: TikTokOrderStatement[] }>(
      "GET", `/finance/202309/orders/${encodeURIComponent(orderId)}/statement_transactions`, {},
    );
    const st = d.statement_transactions[0];
    if (!st) throw new HttpError("TikTok Shop", 200, "EMPTY", `sin transacciones para el pedido ${orderId}`);
    return st;
  }

  private async shopCipher(): Promise<string> {
    if (this.cipher) return this.cipher;
    const shops = await this.authorizedShops();
    if (!shops[0]) throw new HttpError("TikTok Shop", 200, "NO_SHOP", "la app no tiene tiendas autorizadas");
    this.cipher = shops[0].cipher;
    return this.cipher;
  }

  private async call<T>(method: "GET" | "POST", path: string, params: Record<string, string>, body?: string, withShop = true): Promise<T> {
    const all: Record<string, string> = {
      ...params,
      app_key: this.creds.appKey,
      timestamp: String(Math.floor(this.clock().getTime() / 1000)),
      ...(withShop ? { shop_cipher: await this.shopCipher() } : {}),
    };
    all.sign = signTikTok(path, all, body, this.creds.appSecret);
    this.calls++;
    const res = await this.transport({
      method,
      url: `${this.baseUrl}${path}${query(all)}`,
      headers: { "x-tts-access-token": await this.tokens.token(), "content-type": "application/json" },
      ...(body ? { body } : {}),
    });
    const env = parseJson<Envelope<T>>("TikTok Shop", res);
    if (res.status >= 400 || env.code !== 0 || env.data === undefined) {
      throw new HttpError("TikTok Shop", res.status, String(env.code), env.message);
    }
    return env.data;
  }
}
