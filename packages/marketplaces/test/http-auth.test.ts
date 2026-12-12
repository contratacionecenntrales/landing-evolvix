import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  HttpError, LwaTokenProvider, signTikTok, SpApiClient, TikTokTokenProvider, tiktokStringToSign, WalmartClient, withRetry,
  type HttpRequest, type HttpResponse, type Transport,
} from "../src/index.js";

const json = (status: number, body: unknown, headers: Record<string, string> = {}): HttpResponse =>
  ({ status, headers, body: JSON.stringify(body) });

function scripted(responses: HttpResponse[]): { transport: Transport; requests: HttpRequest[] } {
  const requests: HttpRequest[] = [];
  return { requests, transport: async (r) => { requests.push(r); const next = responses.shift(); if (!next) throw new Error("no more responses"); return next; } };
}

describe("withRetry", () => {
  it("retries 429 honouring Retry-After, then exponential backoff on 5xx", async () => {
    const sleeps: number[] = [];
    const s = scripted([json(429, {}, { "retry-after": "2" }), json(503, {}), json(200, { ok: true })]);
    const t = withRetry(s.transport, { retries: 4, baseDelayMs: 100, maxDelayMs: 10_000, sleep: async (ms) => { sleeps.push(ms); } });
    const res = await t({ method: "GET", url: "https://x/y", headers: {} });
    expect(res.status).toBe(200);
    // Retry-After 2 s → 2000 ms; second attempt (attempt 1) → 100 × 2¹ = 200 ms
    expect(sleeps).toEqual([2000, 200]);
  });
  it("does not retry client errors and returns the last response when retries run out", async () => {
    const s1 = scripted([json(400, {})]);
    const t1 = withRetry(s1.transport, { retries: 3, baseDelayMs: 1, maxDelayMs: 1, sleep: async () => {} });
    expect((await t1({ method: "GET", url: "https://x", headers: {} })).status).toBe(400);
    const s2 = scripted([json(500, {}), json(500, {})]);
    const t2 = withRetry(s2.transport, { retries: 1, baseDelayMs: 1, maxDelayMs: 1, sleep: async () => {} });
    expect((await t2({ method: "GET", url: "https://x", headers: {} })).status).toBe(500);
    expect(s2.requests).toHaveLength(2);
  });
});

describe("Login with Amazon + SP-API", () => {
  it("exchanges the refresh token once and reuses the access token until 60 s before expiry", async () => {
    let now = Date.parse("2026-12-06T08:00:00Z");
    const s = scripted([json(200, { access_token: "A1", token_type: "bearer", expires_in: 3600 }), json(200, { access_token: "A2", expires_in: 3600 })]);
    const lwa = new LwaTokenProvider({ clientId: "cid", clientSecret: "sec", refreshToken: "Atzr|r" }, s.transport, () => new Date(now));
    expect(await lwa.token()).toBe("A1");
    now += 3539_000;
    expect(await lwa.token()).toBe("A1");
    now += 2_000; // 3541 s > 3600 − 60
    expect(await lwa.token()).toBe("A2");
    expect(s.requests[0]!.body).toBe("grant_type=refresh_token&refresh_token=Atzr%7Cr&client_id=cid&client_secret=sec");
  });
  it("surfaces LWA and SP-API errors with their codes", async () => {
    const bad = new LwaTokenProvider({ clientId: "c", clientSecret: "s", refreshToken: "r" },
      scripted([json(400, { error: "invalid_grant", error_description: "The request has an invalid grant parameter" })]).transport, () => new Date());
    await expect(bad.token()).rejects.toThrow(/invalid_grant/);

    const s = scripted([json(200, { access_token: "A1", expires_in: 3600 }), json(403, { errors: [{ code: "Unauthorized", message: "Access to requested resource is denied." }] })]);
    const client = new SpApiClient("NA", new LwaTokenProvider({ clientId: "c", clientSecret: "s", refreshToken: "r" }, s.transport, () => new Date()), s.transport);
    const err = await client.getCatalogItem("B0C7K2M4QX", "ATVPDKIKX0DER").catch((e) => e);
    expect(err).toBeInstanceOf(HttpError);
    expect(err.code).toBe("Unauthorized");
    expect(s.requests[1]!.url).toBe("https://sellingpartnerapi-na.amazon.com/catalog/2022-04-01/items/B0C7K2M4QX?marketplaceIds=ATVPDKIKX0DER&includedData=summaries%2CsalesRanks%2Cimages");
    expect(s.requests[1]!.headers["x-amz-access-token"]).toBe("A1");
  });
  it("fees estimate: posts the documented body and rejects a non-Success status", async () => {
    const s = scripted([
      json(200, { access_token: "A1", expires_in: 3600 }),
      json(200, { payload: { FeesEstimateResult: { Status: "ClientError", Error: { Type: "Sender", Code: "InvalidParameterValue", Message: "ASIN not found" } } } }),
    ]);
    const client = new SpApiClient("EU", new LwaTokenProvider({ clientId: "c", clientSecret: "s", refreshToken: "r" }, s.transport, () => new Date()), s.transport);
    await expect(client.getMyFeesEstimateForAsin("B0X", "A1PA6795UKMFR9", { CurrencyCode: "EUR", Amount: 26.99 }, { fba: true, identifier: "lst1" }))
      .rejects.toThrow(/InvalidParameterValue/);
    expect(s.requests[1]!.url).toBe("https://sellingpartnerapi-eu.amazon.com/products/fees/v0/items/B0X/feesEstimate");
    expect(JSON.parse(s.requests[1]!.body!)).toEqual({ FeesEstimateRequest: {
      MarketplaceId: "A1PA6795UKMFR9", IsAmazonFulfilled: true, Identifier: "lst1",
      PriceToEstimateFees: { ListingPrice: { CurrencyCode: "EUR", Amount: 26.99 }, Shipping: { CurrencyCode: "EUR", Amount: 0 } },
    } });
  });
});

describe("TikTok Shop signing and tokens", () => {
  it("builds the documented string to sign (sorted params, no sign/access_token, path first, body last)", () => {
    const params = { timestamp: "1765008000", app_key: "29a39d", shop_cipher: "ROW_x", access_token: "tok", sign: "old" };
    const sts = tiktokStringToSign("/product/202309/products/search", params, '{"status":"ACTIVATE"}', "sec");
    expect(sts).toBe('sec/product/202309/products/searchapp_key29a39dshop_cipherROW_xtimestamp1765008000{"status":"ACTIVATE"}sec');
    expect(signTikTok("/product/202309/products/search", params, '{"status":"ACTIVATE"}', "sec"))
      .toBe(createHmac("sha256", "sec").update(sts).digest("hex"));
  });
  it("refreshes the access token and renews it 10 minutes before expiry", async () => {
    let now = Date.parse("2026-12-06T08:00:00Z");
    const exp = now / 1000 + 7 * 86_400;
    const s = scripted([json(200, { code: 0, message: "success", data: { access_token: "T1", access_token_expire_in: exp } })]);
    const p = new TikTokTokenProvider({ appKey: "k", appSecret: "s", refreshToken: "R" }, s.transport, () => new Date(now));
    expect(await p.token()).toBe("T1");
    now += 86_400_000;
    expect(await p.token()).toBe("T1");
    expect(s.requests).toHaveLength(1);
    expect(s.requests[0]!.url).toBe("https://auth.tiktok-shops.com/api/v2/token/refresh?app_key=k&app_secret=s&refresh_token=R&grant_type=refresh_token");
  });
});

describe("Walmart", () => {
  it("client-credentials token with Basic auth and service headers", async () => {
    const s = scripted([json(200, { access_token: "W1", token_type: "Bearer", expires_in: 900 }), json(200, { items: [] })]);
    const w = new WalmartClient({ clientId: "id", clientSecret: "secret" }, s.transport, () => new Date(), () => "corr-1");
    expect(await w.searchCatalog("silicone")).toEqual([]);
    expect(s.requests[0]!.headers.authorization).toBe(`Basic ${Buffer.from("id:secret").toString("base64")}`);
    expect(s.requests[0]!.body).toBe("grant_type=client_credentials");
    expect(s.requests[1]!.headers).toMatchObject({ "WM_SEC.ACCESS_TOKEN": "W1", "WM_SVC.NAME": "Evolvix Commerce OS", "WM_QOS.CORRELATION_ID": "corr-1" });
  });
});
