import { describe, expect, it } from "vitest";
import { analyzeCatalog, CATALOG_MARKETPLACES, scanMarketplaces, type CatalogListing, type CatalogScanResult } from "../src/catalog.js";
import { createIntelligenceConnectors } from "../src/connectors/factory.js";

const clock = () => new Date("2026-12-06T10:00:00Z");
const sweepsOk = (mps: CatalogListing["marketplace"][]) => mps.map((m) => ({ keyword: "k", marketplace: m, status: "OK" as const, listings: 1 }));

describe("catalog scanner", () => {
  it("sweeps the 12 marketplaces of both SANDBOX niches and resolves products across them", async () => {
    const c = createIntelligenceConnectors({}, { clock, latency: false });
    const scan = await scanMarketplaces(c.forRun(() => {}), ["pet accessories", "kitchen gadgets"], CATALOG_MARKETPLACES);
    expect(scan.sweeps).toHaveLength(24);
    expect(scan.sweeps.every((s) => s.status === "OK")).toBe(true);
    expect(scan.listings.some((l) => l.marketplace === "EBAY_US")).toBe(true);
    expect(scan.listings.some((l) => l.marketplace === "ETSY_US" && l.customizable)).toBe(true);
    const a = analyzeCatalog(scan);
    const lick = a.products.find((p) => p.title.startsWith("Silicone Lick Mat"))!;
    // Same ASIN in Amazon US/EU, plus the CN and US resellers on eBay and the personalised version on Etsy
    expect(lick.marketplaces).toEqual(expect.arrayContaining(["AMAZON_US", "AMAZON_DE", "EBAY_US", "ETSY_US", "TEMU_US"]));
    expect(lick.economics.floorFrom).not.toBeNull();
    expect(lick.opportunities.some((o) => o.includes("Etsy"))).toBe(true);
    // Every product verdict is explained and the analysis is deterministic
    expect(a.products.every((p) => p.reasons.length > 0 && p.nextStep.length > 0)).toBe(true);
    expect(analyzeCatalog(scan).inputHash).toBe(a.inputHash);
    expect(a.summary.products).toBe(a.products.length);
    expect(a.summary.candidates + a.summary.watch + a.summary.discarded).toBe(a.products.length);
  });

  it("computes the screening margin with the SP-API fees and the China floor (hand calculation)", () => {
    const scan: CatalogScanResult = {
      sweeps: sweepsOk(["AMAZON_US", "TEMU_US", "AMAZON_DE"]),
      listings: [
        { keyword: "k", id: "AMAZON_US-B0TEST0001", marketplace: "AMAZON_US", title: "Collapsible Silicone Water Bowl for Dogs", currency: "USD", price: 20, bsr: 1000, offers: 3, source: "SP_API",
          fees: { referralFee: 3, fulfillmentFee: 5, source: "SP-API" } },
        { keyword: "k", id: "TEMU_US-1", marketplace: "TEMU_US", title: "Collapsible Silicone Water Bowl Dogs Travel", currency: "USD", price: 4, source: "APIFY" },
      ],
    };
    const p = analyzeCatalog(scan).products[0]!;
    // landed = 4 × 1.55 = 6.20 · margin = (20 − 3 − 5 − 6.20) / 20 = 0.29 · ratio 20 / 4 = 5 → arbitrage 0.9 + (1 − 0.9) × 0.5 = 0.95
    expect(p.economics.landedCost).toBe(6.2);
    expect(p.economics.margin).toBeCloseTo(0.29, 10);
    expect(p.economics.arbitrageRatio).toBe(5);
    expect(p.components.arbitrage.score).toBeCloseTo(0.95, 10);
    // BSR 1000 → demand 0.9 (only signal); not in Amazon DE although DE was searched → gap in Europe
    expect(p.components.demand.score).toBeCloseTo(0.9, 10);
    expect(p.opportunities.some((o) => o.includes("hueco en Europa"))).toBe(true);
    expect(p.verdict).toBe("CANDIDATO");
  });

  it("never marks a product sold by Amazon as a candidate and caps a margin without fulfilment fee", () => {
    const scan: CatalogScanResult = {
      sweeps: sweepsOk(["AMAZON_US", "WALMART_US", "ALIEXPRESS_US"]),
      listings: [
        { keyword: "k", id: "AMAZON_US-B0TEST0002", marketplace: "AMAZON_US", title: "Bamboo Cutting Board Set", currency: "USD", price: 30, bsr: 300, offers: 2, amazonRetail: true, source: "SP_API",
          fees: { referralFee: 4.5, fulfillmentFee: 6, source: "SP-API" } },
        { keyword: "k", id: "ALIEXPRESS_US-1", marketplace: "ALIEXPRESS_US", title: "Bamboo Cutting Board Set 3 Pieces", currency: "USD", price: 3, source: "APIFY" },
        { keyword: "k", id: "WALMART_US-9", marketplace: "WALMART_US", title: "Stainless Steel Garlic Press Heavy Duty", currency: "USD", price: 18, reviews: 900, source: "WALMART_API" },
        { keyword: "k", id: "ALIEXPRESS_US-9", marketplace: "ALIEXPRESS_US", title: "Stainless Steel Garlic Press Heavy Duty Crusher", currency: "USD", price: 1.5, source: "APIFY" },
      ],
    };
    const a = analyzeCatalog(scan);
    const board = a.products.find((p) => p.title.startsWith("Bamboo"))!;
    expect(board.flags).toContain("AMAZON_RETAIL");
    expect(board.verdict).not.toBe("CANDIDATO");
    const press = a.products.find((p) => p.title.startsWith("Stainless"))!;
    expect(press.flags).toContain("NO_FULFILMENT_FEE");
    expect(press.components.margin.score).toBeLessThanOrEqual(0.6);
  });

  it("records a source without credentials and goes on (LIVE)", async () => {
    const c = createIntelligenceConnectors({ EVOLVIX_MODE: "LIVE" }, { clock, transport: async () => ({ status: 500, headers: {}, body: "" }) });
    const scan = await scanMarketplaces(c.forRun(() => {}), ["pet accessories"], ["EBAY_US", "ETSY_US", "WALMART_US"]);
    expect(scan.sweeps.map((s) => s.status)).toEqual(["NOT_CONFIGURED", "NOT_CONFIGURED", "NOT_CONFIGURED"]);
    expect(scan.sweeps.find((s) => s.marketplace === "ETSY_US")!.error).toContain("ETSY_API_KEY");
    expect(analyzeCatalog(scan).products).toEqual([]);
  });
});
