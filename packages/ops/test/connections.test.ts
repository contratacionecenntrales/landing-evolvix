import { describe, expect, it } from "vitest";
import type { HttpRequest, HttpResponse, Transport } from "@evolvix/marketplaces";
import { CONNECTIONS, connectionsOverview, probeConnection, type ProbeDeps } from "../src/index.js";

const SECRET = "s3cr3t-value-never-shown";
const json = (status: number, body: unknown): HttpResponse => ({ status, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
function router(routes: Array<[RegExp, HttpResponse]>): { transport: Transport; requests: HttpRequest[] } {
  const requests: HttpRequest[] = [];
  return {
    requests,
    transport: async (r) => { requests.push(r); const hit = routes.find(([re]) => re.test(r.url)); if (!hit) throw new Error(`unexpected ${r.url}`); return hit[1]; },
  };
}
const deps = (transport: Transport, extra: Partial<ProbeDeps> = {}): ProbeDeps => {
  let t = 0;
  return { transport, clock: () => new Date("2026-12-08T09:00:00Z"), now: () => (t += 120), metaGraphVersion: "v21.0", ...extra };
};

describe("Conexiones: status from variable names (F10)", () => {
  it("an empty environment: everything missing, Helium 10 first, SANDBOX, no secrets anywhere", () => {
    const o = connectionsOverview({});
    expect(o.mode).toBe("SANDBOX");
    expect(o.connections.map((c) => c.key)).toEqual(["HELIUM10", "AMAZON_NA", "OPENAI", "APIFY", "AMAZON_EU", "META_ADS", "BRIGHTDATA", "TIKTOK_SHOP", "AMAZON_ADS", "TIKTOK_ADS", "WALMART", "EBAY", "ETSY", "EMBEDDINGS", "WEBHOOK"]);
    expect(o.ready).toBe(0);
    expect(o.next?.key).toBe("HELIUM10");
    expect(o.connections.find((c) => c.key === "AMAZON_NA")).toMatchObject({ state: "MISSING", missing: ["SPAPI_LWA_CLIENT_ID", "SPAPI_LWA_CLIENT_SECRET", "SPAPI_REFRESH_TOKEN_NA"], live: false });
  });

  it("partial and ready sources; LIVE only when the mode is LIVE; values never leave the function", () => {
    const env = { EVOLVIX_MODE: "LIVE", SPAPI_LWA_CLIENT_ID: SECRET, SPAPI_LWA_CLIENT_SECRET: SECRET, SPAPI_REFRESH_TOKEN_NA: SECRET, APIFY_TOKEN: SECRET, EVOLVIX_LLM_MODEL: " " };
    const o = connectionsOverview(env, { manualReady: { HELIUM10: true } });
    const by = Object.fromEntries(o.connections.map((c) => [c.key, c]));
    expect(by.AMAZON_NA).toMatchObject({ state: "READY", live: true, missing: [] });
    expect(by.AMAZON_EU).toMatchObject({ state: "PARTIAL", missing: ["SPAPI_REFRESH_TOKEN_EU"] });
    expect(by.APIFY!.state).toBe("PARTIAL");
    expect(by.APIFY!.missing[0]).toMatch(/al menos un actor/);
    expect(by.OPENAI!.state).toBe("MISSING"); // a blank value does not count
    expect(o.ready).toBe(2);
    expect(o.next?.key).toBe("OPENAI");
    expect(JSON.stringify(o)).not.toContain(SECRET);
  });

  it("every source has a guide and either an automatic check or the reason it has none", () => {
    for (const c of CONNECTIONS) {
      expect(c.guide.length, c.key).toBeGreaterThan(0);
      expect(Boolean(c.probe) || Boolean(c.noProbeReason), c.key).toBe(true);
    }
  });
});

describe("Probar conexión (F10)", () => {
  const amazon = { SPAPI_LWA_CLIENT_ID: "id", SPAPI_LWA_CLIENT_SECRET: SECRET, SPAPI_REFRESH_TOKEN_NA: SECRET };

  it("Amazon: a token from LWA proves the app and the refresh token (works in SANDBOX mode too)", async () => {
    const { transport, requests } = router([[/api\.amazon\.com\/auth\/o2\/token/, json(200, { access_token: "Atza|x", expires_in: 3600 })]]);
    const r = await probeConnection("AMAZON_NA", amazon, deps(transport));
    expect(r).toMatchObject({ key: "AMAZON_NA", ok: true, mode: "SANDBOX", latencyMs: 120 });
    expect(r.detail).toMatch(/región NA/);
    expect(requests).toHaveLength(1);
    expect(JSON.stringify(r)).not.toContain(SECRET);
  });

  it("Amazon: rejected credentials are explained, without echoing them", async () => {
    const { transport } = router([[/token/, json(401, { error: "invalid_client", error_description: "Client authentication failed" })]]);
    const r = await probeConnection("AMAZON_NA", amazon, deps(transport));
    expect(r.ok).toBe(false);
    expect(r.detail).toMatch(/LWA 401 invalid_client.*credenciales rechazadas/);
    expect(JSON.stringify(r)).not.toContain(SECRET);
  });

  it("Amazon Ads: the Ads app's token per configured region and the seller profiles it can see", async () => {
    const ads = { AMAZON_ADS_CLIENT_ID: "ads-app", AMAZON_ADS_CLIENT_SECRET: SECRET, AMAZON_ADS_REFRESH_TOKEN_NA: SECRET };
    const { transport, requests } = router([
      [/api\.amazon\.com\/auth\/o2\/token/, json(200, { access_token: "Atza|ads", expires_in: 3600 })],
      [/advertising-api\.amazon\.com\/v2\/profiles/, json(200, [
        { profileId: 1, countryCode: "US", currencyCode: "USD", timezone: "America/Los_Angeles", accountInfo: { marketplaceStringId: "ATVPDKIKX0DER", id: "S", type: "seller" } },
        { profileId: 2, countryCode: "US", currencyCode: "USD", timezone: "America/Los_Angeles", accountInfo: { marketplaceStringId: "ATVPDKIKX0DER", id: "V", type: "vendor" } },
      ])],
    ]);
    const r = await probeConnection("AMAZON_ADS", ads, deps(transport));
    expect(r).toMatchObject({ key: "AMAZON_ADS", ok: true });
    expect(r.checks).toEqual([{ name: "Región NA", ok: true, detail: "1 perfil(es) de vendedor: AMAZON_US" }]);
    // only the configured region is asked; the profile call carries the Ads app id, never the secret
    expect(requests.filter((q) => q.url.includes("/v2/profiles"))).toHaveLength(1);
    expect(requests.find((q) => q.url.includes("/v2/profiles"))!.headers["amazon-advertising-api-clientid"]).toBe("ads-app");
    expect(JSON.stringify(r)).not.toContain(SECRET);

    const none = router([[/token/, json(200, { access_token: "t", expires_in: 3600 })], [/profiles/, json(200, [])]]);
    const empty = await probeConnection("AMAZON_ADS", ads, deps(none.transport));
    expect(empty.ok).toBe(false);
    expect(empty.detail).toMatch(/sin perfiles de vendedor/);
  });

  it("TikTok Ads (mejora 7): the advertiser's currency and time zone with the access token; an API error code fails without echoing it", async () => {
    const env = { TIKTOK_ADS_ACCESS_TOKEN: SECRET, TIKTOK_ADS_ADVERTISER_ID: "7300000000000000001" };
    const { transport, requests } = router([[/business-api\.tiktok\.com\/open_api\/v1\.3\/advertiser\/info/, json(200, { code: 0, message: "OK", data: { list: [{ advertiser_id: "7300000000000000001", currency: "USD", timezone: "America/Los_Angeles" }] } })]]);
    const r = await probeConnection("TIKTOK_ADS", env, deps(transport));
    expect(r).toMatchObject({ key: "TIKTOK_ADS", ok: true });
    expect(r.detail).toMatch(/USD.*America\/Los_Angeles/);
    expect(requests[0]!.headers["access-token"] ?? requests[0]!.headers["Access-Token"]).toBe(SECRET);
    expect(JSON.stringify(r)).not.toContain(SECRET);
    const bad = router([[/advertiser\/info/, json(200, { code: 40105, message: "Access token is expired" })]]);
    const f = await probeConnection("TIKTOK_ADS", env, deps(bad.transport));
    expect(f.ok).toBe(false);
    expect(f.detail).toMatch(/expired/);
    expect(JSON.stringify(f)).not.toContain(SECRET);
  });

  it("Apify: token plus every configured actor; a missing actor fails the check and names it", async () => {
    const { transport } = router([
      [/\/v2\/users\/me$/, json(200, { data: { username: "evolvix" } })],
      [/\/v2\/acts\/acme~tiktok-shop$/, json(200, { data: { id: "a1" } })],
      [/\/v2\/acts\/acme~meta-ads$/, json(404, { error: { type: "record-not-found" } })],
    ]);
    const r = await probeConnection("APIFY", { APIFY_TOKEN: SECRET, APIFY_TIKTOK_SHOP_ACTOR: "acme/tiktok-shop", APIFY_META_ADS_ACTOR: "acme/meta-ads" }, deps(transport));
    expect(r.ok).toBe(false);
    expect(r.checks.map((c) => [c.name, c.ok])).toEqual([["APIFY_TIKTOK_SHOP_ACTOR", true], ["APIFY_META_ADS_ACTOR", false]]);
    expect(r.detail).toMatch(/usuario evolvix.*1\/2 actor.*APIFY_META_ADS_ACTOR/);
  });

  it("nothing is called for an unconfigured source or one without an automatic check", async () => {
    const { transport, requests } = router([]);
    expect(await probeConnection("WALMART", {}, deps(transport))).toMatchObject({ ok: null, detail: expect.stringMatching(/Sin configurar: faltan WALMART_CLIENT_ID/) });
    expect(await probeConnection("WEBHOOK", { EVOLVIX_ALERT_WEBHOOK_URL: "https://hooks" }, deps(transport))).toMatchObject({ ok: null, detail: expect.stringMatching(/no publicar mensajes/) });
    expect(await probeConnection("HELIUM10", {}, deps(transport))).toMatchObject({ ok: null });
    expect(requests).toHaveLength(0);
  });

  it("Claude API and Voyage checks are injected (SDK in @evolvix/agents, embedder in @evolvix/jarvis)", async () => {
    const { transport } = router([]);
    const env = { EVOLVIX_LLM_MODEL: "configured-model", OPENAI_API_KEY: SECRET };
    expect(await probeConnection("OPENAI", env, deps(transport, { openai: async () => "Credenciales válidas" }))).toMatchObject({ ok: true, detail: "Credenciales válidas" });
    expect(await probeConnection("OPENAI", env, deps(transport, { openai: async () => { throw new Error("401"); } }))).toMatchObject({ ok: false, detail: "401" });
  });
});

describe("eBay y Etsy (escáner de catálogo)", () => {
  it("probe eBay with the application token and Etsy with the ping, never showing the keys", async () => {
    const { probeConnection } = await import("../src/probes.js");
    const seen: string[] = [];
    const transport = async (req: { method: string; url: string; headers?: Record<string, string> }) => {
      seen.push(`${req.method} ${req.url}`);
      if (req.url.includes("ebay")) return { status: 200, body: JSON.stringify({ access_token: "t", expires_in: 7200 }) };
      return { status: 200, body: JSON.stringify({ application_id: 42 }) };
    };
    const env = { EBAY_CLIENT_ID: "ebay-id-secret-1", EBAY_CLIENT_SECRET: "ebay-secret-xyz", ETSY_API_KEY: "etsy-key-abc" };
    const deps = { transport, clock: () => new Date("2026-12-12T10:00:00Z"), now: () => 0 } as never;
    const e = await probeConnection("EBAY", env, deps);
    const t = await probeConnection("ETSY", env, deps);
    expect(e.ok).toBe(true);
    expect(t.ok).toBe(true);
    expect(t.detail).toContain("42");
    expect(seen).toEqual(["POST https://api.ebay.com/identity/v1/oauth2/token", "GET https://openapi.etsy.com/v3/application/openapi-ping"]);
    expect(JSON.stringify([e, t])).not.toMatch(/ebay-secret-xyz|etsy-key-abc/);
  });
});
