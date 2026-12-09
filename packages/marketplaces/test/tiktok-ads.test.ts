import { describe, expect, it } from "vitest";
import { createMarketplaceGateway, SANDBOX_RECORDINGS, TikTokAdsClient, type Transport } from "../src/index.js";

const AT = new Date("2026-12-07T23:00:00Z");
const PRODUCT = "1729587463920817215";
const ref = { marketplace: "TIKTOK_US" as const, externalId: PRODUCT, from: new Date("2026-09-15T00:00:00Z"), to: AT };

describe("mejora 7 · TikTok Ads (API for Business) in the TikTok Shop launch reading", () => {
  it("SANDBOX: campaigns named with the product id, complete days in the advertiser's time zone, chunks of ≤ 30 days × 2 pages", async () => {
    const r = await createMarketplaceGateway({}, { clock: () => AT }).gateway.launchSales(ref);
    const a = r.advertising!;
    // 00:00 UTC on 15 Sep is 14 Sep in Los Angeles; yesterday there = 6 Dec → 84 days
    expect(a).toMatchObject({ status: "READ", mode: "SANDBOX", source: "TIKTOK_ADS_CAMPAIGNS", from: "2026-09-14", to: "2026-12-06", days: 84, timeZone: "America/Los_Angeles", coversLaunch: true });
    // the recorded campaign: 0.80 + 0.05 × (day index mod 5) a day from 15 Sep (index 0) to 6 Dec (index 82); the brand campaign is ignored
    let spend = 0;
    for (let i = 0; i <= 82; i++) spend += Math.round((0.8 + 0.05 * (i % 5)) * 100) / 100;
    expect(a.spend).toBeCloseTo(spend, 2);
    expect(a.attributedSales! / a.spend!).toBeCloseTo(3.1, 1);
    expect(a.windowGrossRevenue).toBe(r.grossRevenue);
    expect(a.detail).toMatch(/1 campaña/);
    // advertiser 1 + 3 chunks × 2 pages
    expect(a.calls).toBe(7);
  });

  it("no campaign with the product id → NOT_AVAILABLE with what to do; an API error code → FAILED; LIVE without keys → UNCONFIGURED", async () => {
    // the same recordings with campaign names that do not carry the product id
    const renamed = JSON.parse(JSON.stringify(SANDBOX_RECORDINGS.tiktok).replaceAll(`GMV Max · ${PRODUCT}`, "GMV Max")) as typeof SANDBOX_RECORDINGS.tiktok;
    const other = await createMarketplaceGateway({}, { clock: () => AT, recordings: { tiktok: renamed } }).gateway.launchSales(ref);
    expect(other.advertising).toMatchObject({ status: "NOT_AVAILABLE", spend: null });
    expect(other.advertising!.detail).toMatch(/id del producto/);

    const failing: Transport = async () => ({ status: 200, headers: {}, body: JSON.stringify({ code: 40105, message: "Access token is expired" }) });
    const client = new TikTokAdsClient({ accessToken: "x", advertiserId: "1" }, failing);
    await expect(client.advertiser()).rejects.toThrow(/expired/);

    const live = createMarketplaceGateway({ EVOLVIX_MODE: "LIVE" }, { clock: () => AT, transport: async () => { throw new Error("no network in tests"); } }).gateway;
    const st = (live as unknown as { connectors: { unconfigured: Record<string, string> } }).connectors.unconfigured;
    expect(st.TIKTOK_ADS).toMatch(/TIKTOK_ADS_ACCESS_TOKEN/);
  });
});
