import { describe, expect, it } from "vitest";
import type { FeeQuote, ListingRef, MarketObservation } from "@evolvix/marketplaces";
import { feeAlerts, observationAlerts, reconcileAlerts, type DetectedAlert } from "../src/index.js";

const listing: ListingRef = {
  listingId: "l1", productId: "p1", productName: "Silicone 4-pack", marketplace: "AMAZON_US", externalId: "B0X",
  sellingPrice: 25, categoryPath: "Home & Kitchen", dimensions: { lengthCm: 20, widthCm: 15, heightCm: 8, weightKg: 0.55 },
};
const obs = (o: Partial<MarketObservation>): MarketObservation => ({
  marketplace: "AMAZON_US", externalId: "B0X", observedAt: "2026-12-06T08:00:00Z", source: "AMAZON_SPAPI", mode: "SANDBOX", currency: "USD", ...o,
});
const kinds = (a: DetectedAlert[]) => a.map((x) => x.kind).sort();

describe("observation alerts (thresholds of evolvix-ops-2026.12)", () => {
  it("price drop ≥ 8 % between observations; undercut ≥ 10 % below our price", () => {
    // 24 → 22.08 is exactly −8 % → alert; 22.08 vs 25 × 0.9 = 22.5 → undercut
    expect(kinds(observationAlerts({ listing }, obs({ price: 24 }), obs({ price: 22.08 })))).toEqual(["PRICE_DROP", "UNDERCUT"]);
    // 24 → 22.2 is −7.5 % → no drop; 22.2 < 22.5 → undercut only
    expect(kinds(observationAlerts({ listing }, obs({ price: 24 }), obs({ price: 22.2 })))).toEqual(["UNDERCUT"]);
    expect(observationAlerts({ listing }, null, obs({ price: 23 }))).toEqual([]);
  });
  it("BSR +30 %, offer surge (+50 % and ≥ 3 more), Amazon Retail present", () => {
    const a = observationAlerts({ listing }, obs({ bsr: 1000, offerCount: 4 }), obs({ bsr: 1300, offerCount: 7, amazonRetailOffer: true }));
    expect(kinds(a)).toEqual(["AMAZON_RETAIL_ENTERED", "BSR_WORSENED", "OFFER_SURGE"]);
    expect(a.find((x) => x.kind === "AMAZON_RETAIL_ENTERED")).toMatchObject({ severity: "CRITICAL", stateful: true });
    // 4 → 6 is +50 % but only +2 offers → no surge; BSR +29.9 % → no alert
    expect(observationAlerts({ listing }, obs({ bsr: 1000, offerCount: 4 }), obs({ bsr: 1299, offerCount: 6 }))).toEqual([]);
  });
});

describe("fee alerts", () => {
  const q = (o: Partial<FeeQuote>): FeeQuote => ({
    marketplace: "AMAZON_US", externalId: "B0X", price: 25, currency: "USD", referralFee: 3.75, referralRate: 0.15, fulfillmentFee: 5,
    otherFees: 0, totalFees: 8.75, source: "SP_API_FEES_ESTIMATE", sourceLabel: "SP-API", version: "v0", asOf: "2026-12-06",
    estimated: false, mode: "SANDBOX", details: [], ...o,
  });
  it("+0.25 per unit (or +5 %) on the same source and price", () => {
    expect(feeAlerts({ listing }, q({}), q({ fulfillmentFee: 5.25, totalFees: 9 }))).toHaveLength(1);
    expect(feeAlerts({ listing }, q({}), q({ fulfillmentFee: 5.2, totalFees: 8.95 }))).toHaveLength(0);
  });
  it("a change of source or price is not a fee increase", () => {
    expect(feeAlerts({ listing }, q({ source: "TIKTOK_RATE_CARD" }), q({ totalFees: 12 }))).toHaveLength(0);
    expect(feeAlerts({ listing }, q({ price: 20 }), q({ totalFees: 12 }))).toHaveLength(0);
  });
});

describe("reconcileAlerts", () => {
  const d = (key: string, stateful = true): DetectedAlert => ({
    kind: "UNDERCUT", severity: "WARNING", key, productId: "p1", listingId: "l1", marketplace: "AMAZON_US", title: key, body: "", data: {}, stateful,
  });
  it("closes stateful alerts not detected again inside the scan scope only; never event alerts", () => {
    const open = [
      { id: "a1", key: "UNDERCUT:l1", stateful: true, productId: "p1", listingId: "l1" },
      { id: "a2", key: "PRICE_DROP:l1", stateful: false, productId: "p1", listingId: "l1" },
      { id: "a3", key: "UNDERCUT:l9", stateful: true, productId: "p9", listingId: "l9" },
      { id: "a4", key: "MARGIN_BELOW_FLOOR:p1", stateful: true, productId: "p1", listingId: null },
    ];
    const r = reconcileAlerts(open, [d("AMAZON_RETAIL_ENTERED:l1"), d("AMAZON_RETAIL_ENTERED:l1")], { productIds: ["p1"], listingIds: ["l1"] });
    expect(r.upsert).toHaveLength(1);
    expect(r.resolve).toEqual(["a1", "a4"]);
  });
});
