import { gzipSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createMarketplaceGateway, fetchTransport, MARKETPLACES_POLICY, zonedMidnight, type HttpRequest, type Transport } from "../src/index.js";

const AT = new Date("2026-12-07T23:00:00Z");
const gw = () => createMarketplaceGateway({}, { clock: () => AT }).gateway;
const LIVE_ENV = { EVOLVIX_MODE: "LIVE", SPAPI_LWA_CLIENT_ID: "id", SPAPI_LWA_CLIENT_SECRET: "s", SPAPI_REFRESH_TOKEN_NA: "r", AMAZON_ADS_CLIENT_ID: "ads-app", AMAZON_ADS_CLIENT_SECRET: "x", AMAZON_ADS_REFRESH_TOKEN_NA: "ar" };

describe("F11·E2 · Amazon Ads (Sponsored Products) in the launch reading", () => {
  it("SANDBOX: last 90 complete days in the advertiser's time zone, our ASIN only, TACoS base from the Sales API by day", async () => {
    const g = gw();
    const r = await g.launchSales({ marketplace: "AMAZON_US", externalId: "B0C7K2M4QX", from: new Date("2026-09-01T00:00:00Z"), to: AT });
    expect(r.errors).toEqual([]);
    const a = r.advertising!;
    // 23:00 UTC on 7 Dec is 15:00 in Los Angeles → yesterday = 6 Dec; 90 days back = 8 Sep (launch: 31 Aug there)
    expect(a).toMatchObject({ status: "READ", mode: "SANDBOX", from: "2026-09-08", to: "2026-12-06", days: 90, timeZone: "America/Los_Angeles", coversLaunch: false });
    expect(a.spend).toBeGreaterThan(0);
    // the recorded curves: ACOS 34 % → 19 %, share of sales from ads 45 % → 24 %
    expect(a.spend! / a.attributedSales!).toBeGreaterThan(0.19);
    expect(a.spend! / a.attributedSales!).toBeLessThan(0.34);
    // the window sells less than the whole launch (31 Aug – 7 Sep fall outside it)
    expect(a.windowUnits!).toBeLessThan(r.units!);
    expect(a.windowGrossRevenue! / a.windowUnits!).toBeCloseTo(22.49, 2);
    // profiles 1 + 3 reports of ≤ 31 days × (request, status, download) + Sales API by day 1
    expect(a.calls).toBe(11);
    // + 2 pages of FBA inventory (mejora 6)
    expect(r.calls).toBe(2 + 11 + 2);

    // a second launch of the same marketplace reuses the profile and the reports: only its Sales API call
    const fan = await g.launchSales({ marketplace: "AMAZON_US", externalId: "B0CN7T5VXD", from: new Date("2026-10-06T00:00:00Z"), to: AT });
    expect(fan.advertising).toMatchObject({ status: "READ", from: "2026-10-05", days: 63, coversLaunch: true, calls: 1 });
    // since the launch, the TACoS base is the whole launch
    expect(fan.advertising!.windowUnits).toBe(fan.units);
    expect(fan.advertising!.windowGrossRevenue).toBeCloseTo(fan.grossRevenue!, 2);
  });

  it("filters out other advertised ASINs of the account", async () => {
    const r = await gw().launchSales({ marketplace: "AMAZON_US", externalId: "B0NOTADVERT", from: new Date("2026-11-01T00:00:00Z"), to: AT });
    // no sales recorded for this ASIN → no reading; ads are read only after sales
    expect(r.advertising?.spend ?? 0).toBe(0);
  });

  it("LIVE without Ads keys: the sales reading works and the ads block says what is missing", async () => {
    const spy: Transport = async (req) => ({ status: 200, headers: {}, body: JSON.stringify(req.url.includes("/auth/o2/token") ? { access_token: "t", expires_in: 3600 } : { payload: [{ interval: "x", unitCount: 0, orderItemCount: 0, orderCount: 0, averageUnitPrice: { amount: "0", currencyCode: "USD" }, totalSales: { amount: "0", currencyCode: "USD" } }] }) });
    const { AMAZON_ADS_CLIENT_ID: _a, ...noAds } = LIVE_ENV;
    const r = await createMarketplaceGateway(noAds, { clock: () => AT, transport: spy }).gateway.launchSales({ marketplace: "AMAZON_US", externalId: "B0X", from: new Date("2026-11-01T00:00:00Z"), to: AT });
    expect(r.errors).toEqual([]);
    expect(r.advertising).toMatchObject({ status: "UNCONFIGURED", mode: "UNCONFIGURED", spend: null });
    expect(r.advertising!.detail).toMatch(/AMAZON_ADS_CLIENT_ID/);
  });

  it("LIVE: Ads headers, report v3 body, duplicate → same report, pending → says so without failing; the file is downloaded without Amazon headers", async () => {
    const seen: HttpRequest[] = [];
    let statusCalls = 0;
    const live: Transport = async (req) => {
      seen.push(req);
      const u = new URL(req.url);
      const json = (status: number, body: unknown) => ({ status, headers: {}, body: JSON.stringify(body) });
      if (u.pathname === "/auth/o2/token") return json(200, { access_token: "tok", expires_in: 3600 });
      if (u.pathname === "/sales/v1/orderMetrics") return json(200, { payload: [{ interval: "2026-11-30T00:00:00-08:00--2026-12-01T00:00:00-08:00", unitCount: 10, orderItemCount: 10, orderCount: 10, averageUnitPrice: { amount: "20.00", currencyCode: "USD" }, totalSales: { amount: "200.00", currencyCode: "USD" } }] });
      if (u.pathname.includes("feesEstimate")) return json(500, {});
      if (u.pathname === "/v2/profiles") return json(200, [{ profileId: 42, countryCode: "US", currencyCode: "USD", timezone: "America/Los_Angeles", accountInfo: { marketplaceStringId: "ATVPDKIKX0DER", id: "S", type: "seller" } }]);
      if (u.pathname === "/reporting/reports") return json(425, { code: "425", detail: "The Request is a duplicate of : 0f9e8d7c-6b5a-4f3e-9d2c-1b0a9f8e7d6c" });
      if (u.pathname.startsWith("/reporting/reports/")) { statusCalls++; return json(200, { reportId: "0f9e8d7c-6b5a-4f3e-9d2c-1b0a9f8e7d6c", status: "PROCESSING" }); }
      return json(404, {});
    };
    const sleeps: number[] = [];
    const r = await createMarketplaceGateway(LIVE_ENV, { clock: () => AT, transport: live, sleep: async (ms) => { sleeps.push(ms); } }).gateway
      .launchSales({ marketplace: "AMAZON_US", externalId: "B0X", from: new Date("2026-11-30T12:00:00Z"), to: AT });
    expect(r.units).toBe(10);
    expect(r.advertising).toMatchObject({ status: "PENDING", mode: "LIVE" });
    expect(r.advertising!.detail).toMatch(/0f9e8d7c.*próxima lectura/);
    const { maxPolls, pollMs } = MARKETPLACES_POLICY.ads;
    expect(statusCalls).toBe(maxPolls);
    expect(sleeps).toEqual(Array(maxPolls - 1).fill(pollMs));
    const create = seen.find((q) => q.url.endsWith("/reporting/reports"))!;
    expect(create.headers).toMatchObject({ "amazon-advertising-api-clientid": "ads-app", "amazon-advertising-api-scope": "42", authorization: "Bearer tok", "content-type": "application/vnd.createasyncreportrequest.v3+json" });
    // reports are aligned to the end of the window (31 days), shared by every launch of the marketplace
    expect(JSON.parse(create.body!)).toMatchObject({ startDate: "2026-11-06", endDate: "2026-12-06", configuration: { reportTypeId: "spAdvertisedProduct", timeUnit: "DAILY", format: "GZIP_JSON", groupBy: ["advertiser"] } });
    // Ads LWA token from the NA Ads token endpoint, with the Ads app
    expect(seen.some((q) => q.url === "https://api.amazon.com/auth/o2/token" && q.body!.includes("client_id=ads-app"))).toBe(true);
  });

  it("LIVE: a completed report is downloaded from its pre-signed URL, gunzipped, without Amazon headers", async () => {
    const seen: HttpRequest[] = [];
    const rows = [
      { date: "2026-12-05", advertisedAsin: "B0X", cost: 12.5, sales7d: 50, purchases7d: 2, unitsSoldClicks7d: 2, clicks: 14, impressions: 3000 },
      { date: "2026-12-06", advertisedAsin: "B0X", cost: 7.5, sales7d: 30, purchases7d: 1, unitsSoldClicks7d: 1, clicks: 8, impressions: 2000 },
      { date: "2026-12-06", advertisedAsin: "B0Y", cost: 99, sales7d: 1, purchases7d: 0, unitsSoldClicks7d: 0, clicks: 1, impressions: 10 },
    ];
    const live: Transport = async (req) => {
      seen.push(req);
      const u = new URL(req.url);
      const json = (body: unknown) => ({ status: 200, headers: {}, body: JSON.stringify(body) });
      if (u.pathname === "/auth/o2/token") return json({ access_token: "tok", expires_in: 3600 });
      if (u.pathname === "/sales/v1/orderMetrics") {
        return u.searchParams.get("granularity") === "Day"
          ? json({ payload: [5, 6].map((d) => ({ interval: `2026-12-0${d}T00:00:00-08:00--2026-12-0${d + 1}T00:00:00-08:00`, unitCount: 4, orderItemCount: 4, orderCount: 4, averageUnitPrice: { amount: "25", currencyCode: "USD" }, totalSales: { amount: "100.00", currencyCode: "USD" } })) })
          : json({ payload: [{ interval: "x", unitCount: 8, orderItemCount: 8, orderCount: 8, averageUnitPrice: { amount: "25", currencyCode: "USD" }, totalSales: { amount: "200.00", currencyCode: "USD" } }] });
      }
      if (u.pathname.includes("feesEstimate")) return { status: 500, headers: {}, body: "{}" };
      if (u.pathname === "/v2/profiles") return json([{ profileId: 7, countryCode: "US", currencyCode: "USD", timezone: "America/Los_Angeles", accountInfo: { marketplaceStringId: "ATVPDKIKX0DER", id: "S", type: "seller" } }]);
      if (u.pathname === "/reporting/reports") return json({ reportId: "r-1", status: "PENDING" });
      if (u.pathname === "/reporting/reports/r-1") return json({ reportId: "r-1", status: "COMPLETED", url: "https://bucket.s3.amazonaws.com/r-1.json.gz?X-Amz-Signature=abc" });
      if (u.host === "bucket.s3.amazonaws.com") return json(rows);
      return { status: 404, headers: {}, body: "{}" };
    };
    const r = await createMarketplaceGateway(LIVE_ENV, { clock: () => AT, transport: live, sleep: async () => {} }).gateway
      .launchSales({ marketplace: "AMAZON_US", externalId: "B0X", from: new Date("2026-12-05T12:00:00Z"), to: AT });
    // launch at 04:00 on 5 Dec in Los Angeles → window 5–6 Dec, the whole launch
    expect(r.advertising).toMatchObject({ status: "READ", from: "2026-12-05", to: "2026-12-06", days: 2, coversLaunch: true, spend: 20, attributedSales: 80, adOrders: 3, clicks: 22, windowUnits: 8, windowGrossRevenue: 200 });
    const download = seen.find((q) => q.url.startsWith("https://bucket.s3"))!;
    expect(download.headers).toEqual({});
    expect(download.decode).toBe("gzip");
    const daily = new URL(seen.find((q) => q.url.includes("granularity=Day"))!.url);
    expect(daily.searchParams.get("interval")).toBe("2026-12-05T00:00:00-08:00--2026-12-07T00:00:00-08:00");
    expect(daily.searchParams.get("granularityTimeZone")).toBe("America/Los_Angeles");
  });

  it("no advertiser profile in the marketplace → NO_PROFILE, never a zero TACoS", async () => {
    const live: Transport = async (req) => {
      const u = new URL(req.url);
      const json = (body: unknown) => ({ status: 200, headers: {}, body: JSON.stringify(body) });
      if (u.pathname === "/auth/o2/token") return json({ access_token: "tok", expires_in: 3600 });
      if (u.pathname === "/sales/v1/orderMetrics") return json({ payload: [{ interval: "x", unitCount: 0, orderItemCount: 0, orderCount: 0, averageUnitPrice: { amount: "0", currencyCode: "USD" }, totalSales: { amount: "0", currencyCode: "USD" } }] });
      if (u.pathname === "/v2/profiles") return json([{ profileId: 1, countryCode: "CA", currencyCode: "CAD", timezone: "America/Los_Angeles", accountInfo: { marketplaceStringId: "A2EUQ1WTGCTBG2", id: "S", type: "seller" } }]);
      return { status: 404, headers: {}, body: "{}" };
    };
    const r = await createMarketplaceGateway(LIVE_ENV, { clock: () => AT, transport: live }).gateway.launchSales({ marketplace: "AMAZON_US", externalId: "B0X", from: new Date("2026-11-01T00:00:00Z"), to: AT });
    expect(r.advertising).toMatchObject({ status: "NO_PROFILE", spend: null });
  });
});

describe("transport and time zones", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("fetchTransport gunzips a gzip report body (and leaves an already inflated one alone)", async () => {
    const payload = JSON.stringify([{ date: "2026-12-06", cost: 1 }]);
    for (const bytes of [gzipSync(payload), Buffer.from(payload)]) {
      vi.stubGlobal("fetch", async () => new Response(bytes, { status: 200 }));
      const res = await fetchTransport()({ method: "GET", url: "https://bucket/x.json.gz", headers: {}, decode: "gzip" });
      expect(JSON.parse(res.body)).toEqual([{ date: "2026-12-06", cost: 1 }]);
    }
  });

  it("local midnight with the offset of that day (DST)", () => {
    expect(zonedMidnight("2026-07-01", "America/Los_Angeles")).toBe("2026-07-01T00:00:00-07:00");
    expect(zonedMidnight("2026-12-01", "America/Los_Angeles")).toBe("2026-12-01T00:00:00-08:00");
    expect(zonedMidnight("2026-12-01", "Europe/Paris")).toBe("2026-12-01T00:00:00+01:00");
    expect(zonedMidnight("2026-12-01", "UTC")).toBe("2026-12-01T00:00:00+00:00");
  });
});
