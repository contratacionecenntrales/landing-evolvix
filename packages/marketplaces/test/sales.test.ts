import { describe, expect, it } from "vitest";
import { createMarketplaceGateway, MARKETPLACES_POLICY, type Transport } from "../src/index.js";

const AT = new Date("2026-12-07T08:00:00Z");
const gw = () => createMarketplaceGateway({}, { clock: () => AT }).gateway;

describe("F11 · launch sales through the connectors", () => {
  it("Amazon: Sales API units and sales, fees estimated at the real average price", async () => {
    const r = await gw().launchSales({ marketplace: "AMAZON_US", externalId: "B0C7K2M4QX", from: new Date("2026-09-01T00:00:00Z"), to: AT });
    expect(r.errors).toEqual([]);
    expect(r).toMatchObject({ mode: "SANDBOX", source: "SP_API_SALES", units: 1164, orders: 1071, currency: "USD", truncated: false, calls: 15 });
    // 2 SP-API calls (sales, fees) + 11 of the ads block (F11·E2, see ads.test.ts) + 2 pages of FBA inventory (mejora 6)
    // 1164 × 22.49 = 26 178.36
    expect(r.grossRevenue).toBeCloseTo(26178.36, 2);
    expect(r.fees).toMatchObject({ source: "SP_API_FEES_ESTIMATE", price: 22.49, estimated: false });
    // referral 15 % of 22.49 = 3.37 (recorded at 2 decimals) → rate 3.37 / 22.49
    expect(r.fees!.referralRate).toBeCloseTo(3.37 / 22.49, 6);
    expect(r.fees!.fulfillmentFee).toBeGreaterThan(0);
  });

  it("asks the Sales API for exactly the launch window, in whole seconds", async () => {
    const seen: string[] = [];
    const spy: Transport = async (req) => { seen.push(req.url); return { status: 200, headers: {}, body: JSON.stringify(req.url.includes("/auth/o2/token") ? { access_token: "t", expires_in: 3600 } : { payload: [{ interval: "x", unitCount: 0, orderItemCount: 0, orderCount: 0, averageUnitPrice: { amount: "0", currencyCode: "USD" }, totalSales: { amount: "0", currencyCode: "USD" } }] }) }; };
    const live = createMarketplaceGateway({ EVOLVIX_MODE: "LIVE", SPAPI_LWA_CLIENT_ID: "id", SPAPI_LWA_CLIENT_SECRET: "s", SPAPI_REFRESH_TOKEN_NA: "r" }, { clock: () => AT, transport: spy }).gateway;
    const r = await live.launchSales({ marketplace: "AMAZON_US", externalId: "B0X", from: new Date("2026-09-01T00:00:00.000Z"), to: AT });
    const url = new URL(seen.find((u) => u.includes("orderMetrics"))!);
    expect(url.searchParams.get("interval")).toBe("2026-09-01T00:00:00Z--2026-12-07T08:00:00Z");
    expect(url.searchParams.get("granularity")).toBe("Total");
    // no units → no fee estimate (nothing to price)
    expect(r).toMatchObject({ units: 0, fees: null, mode: "LIVE" });
  });

  it("TikTok: settled orders of the product → units, revenue, effective fees and affiliate cost", async () => {
    const r = await gw().launchSales({ marketplace: "TIKTOK_US", externalId: "1729587463920817215", from: new Date("2026-09-15T00:00:00Z"), to: AT });
    expect(r.errors).toEqual([]);
    // orders 001 (12 u, 299.88) and 002 (10 u, 249.90) of the recorded statement
    expect(r).toMatchObject({ source: "TIKTOK_SETTLEMENTS", units: 22, orders: 2, truncated: false });
    expect(r.grossRevenue).toBeCloseTo(549.78, 2);
    expect(r.affiliateCost).toBeCloseTo(41.23, 2);
    // (23.99 + 19.99) / 549.78; FBT (42.96 + 35.80) / 22
    expect(r.fees!.referralRate).toBeCloseTo(43.98 / 549.78, 6);
    expect(r.fees!.fulfillmentFee).toBeCloseTo(78.76 / 22, 6);
    expect(r.fees!.price).toBe(24.99);
  });

  it("caps a long window and never estimates: Walmart and unconfigured channels say why", async () => {
    const old = await gw().launchSales({ marketplace: "AMAZON_US", externalId: "B0C7K2M4QX", from: new Date("2020-01-01T00:00:00Z"), to: AT });
    expect((AT.getTime() - Date.parse(old.from)) / 86_400_000).toBe(MARKETPLACES_POLICY.sales.maxWindowDays);
    const w = await gw().launchSales({ marketplace: "WALMART_US", externalId: "5381927460", from: new Date("2026-09-01T00:00:00Z"), to: AT });
    expect(w).toMatchObject({ source: null, units: null });
    expect(w.errors[0]!.message).toMatch(/Walmart/);
    const live = createMarketplaceGateway({ EVOLVIX_MODE: "LIVE" }, { clock: () => AT, transport: async () => { throw new Error("no network"); } }).gateway;
    const u = await live.launchSales({ marketplace: "TIKTOK_US", externalId: "1", from: new Date("2026-09-01T00:00:00Z"), to: AT });
    expect(u).toMatchObject({ mode: "UNCONFIGURED", units: null });
    expect(u.errors[0]!.message).toMatch(/TIKTOK_SHOP_APP_KEY/);
  });
});
