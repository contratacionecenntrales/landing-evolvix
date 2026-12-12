import { describe, expect, it } from "vitest";
import { createMarketplaceGateway } from "../src/index.js";

const AT = new Date("2026-12-07T23:00:00Z");

describe("mejora 6 · FBA stock in the launch reading", () => {
  it("SANDBOX: walks the pages once per marketplace, sums the ASIN's SKUs and ignores other ASINs", async () => {
    const g = createMarketplaceGateway({}, { clock: () => AT }).gateway;
    const c = await g.launchSales({ marketplace: "AMAZON_US", externalId: "B0C7K2M4QX", from: new Date("2026-09-01T00:00:00Z"), to: AT });
    // two SKUs: 380 + 100 fulfillable, 240 shipped to Amazon, 14 reserved, 3 unfulfillable
    expect(c.inventory).toEqual({ status: "READ", source: "SP_API_FBA_INVENTORY", fulfillable: 480, inbound: 240, reserved: 14, unfulfillable: 3, skus: 2, truncated: false, detail: null });
    const fan = await g.launchSales({ marketplace: "AMAZON_US", externalId: "B0CN7T5VXD", from: new Date("2026-10-06T00:00:00Z"), to: AT });
    expect(fan.inventory).toMatchObject({ status: "READ", fulfillable: 470, inbound: 0, skus: 1 });
    // the second launch reuses the walked inventory: only its Sales API, fees and daily sales calls
    expect(fan.calls).toBe(3);
  });

  it("an ASIN without FBA stock is NOT_FOUND with its reason; TikTok has no stock connector yet", async () => {
    const g = createMarketplaceGateway({}, { clock: () => AT }).gateway;
    const r = await g.launchSales({ marketplace: "AMAZON_US", externalId: "B0NOTADVERT", from: new Date("2026-11-01T00:00:00Z"), to: AT });
    expect(r.inventory).toMatchObject({ status: "NOT_FOUND", fulfillable: null });
    expect(r.inventory!.detail).toMatch(/no tiene stock FBA/);
    const t = await g.launchSales({ marketplace: "TIKTOK_US", externalId: "1729587463920817215", from: new Date("2026-09-15T00:00:00Z"), to: AT });
    expect(t.inventory).toMatchObject({ status: "UNSUPPORTED" });
  });
});
