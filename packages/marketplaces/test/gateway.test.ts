import { describe, expect, it } from "vitest";
import { evaluateCandidate, SILICONE_CONTAINERS } from "@evolvix/gatekeeper";
import { applyFeeQuotes, createMarketplaceGateway, rateCardQuote, type FeeQuote } from "../src/index.js";
import { DAY1, DAY2, sandboxListings } from "./helpers.js";

const byKey = (syncs: Awaited<ReturnType<typeof syncAll>>, id: string, mp: string) =>
  syncs.find((s) => s.listing.productId === id && s.listing.marketplace === mp)!;

async function syncAll(at: Date) {
  const { gateway } = createMarketplaceGateway({}, { clock: () => at });
  const out = [];
  for (const l of sandboxListings()) out.push(await gateway.sync(l));
  return out;
}

describe("SANDBOX gateway (recorded responses through the real clients)", () => {
  it("syncs every SANDBOX listing without errors", async () => {
    const syncs = await syncAll(DAY2);
    expect(syncs.flatMap((s) => s.errors)).toEqual([]);
    expect(syncs.every((s) => s.mode === "SANDBOX" && s.observation && s.fees)).toBe(true);
  });

  it("Amazon: Buy Box, lowest price, offers, BSR and real fees at our price", async () => {
    const d1 = byKey(await syncAll(DAY1), "sbx-silicone-containers", "AMAZON_US");
    expect(d1.observation).toMatchObject({ price: 23.99, lowestPrice: 22.49, offerCount: 6, bsr: 2841, bsrCategory: "Home & Kitchen", brand: "Kitchtic", amazonRetailOffer: false });
    // referral 3.75 / 24.99 = 0.150060…; FBA 5.31 from FeeAmount
    expect(d1.fees).toMatchObject({ source: "SP_API_FEES_ESTIMATE", referralFee: 3.75, fulfillmentFee: 5.31, estimated: false, asOf: "2026-12-01" });
    expect(d1.fees!.referralRate).toBeCloseTo(3.75 / 24.99, 12);

    const syncs2 = await syncAll(DAY2);
    expect(byKey(syncs2, "sbx-silicone-containers", "AMAZON_US").observation).toMatchObject({ price: 20.99, offerCount: 9, bsr: 4120 });
    expect(byKey(syncs2, "sbx-magnesium-gummies", "AMAZON_US").observation).toMatchObject({ amazonRetailOffer: true, price: 21.49 });
    expect(byKey(await syncAll(DAY1), "sbx-magnesium-gummies", "AMAZON_US").observation!.amazonRetailOffer).toBe(false);
    expect(byKey(syncs2, "sbx-office-chair", "AMAZON_US").fees!.fulfillmentFee).toBe(47.85);
    // EU marketplaces go to the EU endpoint and match their own marketplace id
    expect(byKey(syncs2, "sbx-silicone-containers", "AMAZON_DE").fees).toMatchObject({ currency: "EUR", referralFee: 4.05, fulfillmentFee: 3.69 });
    expect(byKey(syncs2, "sbx-silicone-containers", "AMAZON_UK").fees).toMatchObject({ currency: "GBP", referralFee: 3.45, fulfillmentFee: 3.41 });
    expect(byKey(await syncAll(DAY1), "sbx-silicone-containers", "AMAZON_UK").fees!.fulfillmentFee).toBe(3.08);
  });

  it("TikTok: settlements when the sample is large enough, rate card otherwise", async () => {
    const syncs = await syncAll(DAY2);
    const sil = byKey(syncs, "sbx-silicone-containers", "TIKTOK_US");
    // 22 units ≥ 20: referral (23.99 + 19.99) / (299.88 + 249.90) = 43.98 / 549.78; FBT (42.96 + 35.80) / 22 = 3.58
    expect(sil.fees!.source).toBe("TIKTOK_SETTLEMENTS");
    expect(sil.fees!.referralRate).toBeCloseTo(43.98 / 549.78, 12);
    expect(sil.fees!.fulfillmentFee).toBeCloseTo(3.58, 12);
    expect(sil.observation).toMatchObject({ price: 24.99, status: "ACTIVATE" });
    const gum = byKey(syncs, "sbx-magnesium-gummies", "TIKTOK_US");
    // 7 units < 20 → TikTok US rate card 8 %
    expect(gum.fees).toMatchObject({ source: "TIKTOK_RATE_CARD", referralRate: 0.08, fulfillmentFee: null, estimated: true });
  });

  it("Walmart: reference item from the search page and rate-card fees", async () => {
    const w = byKey(await syncAll(DAY2), "sbx-silicone-containers", "WALMART_US");
    expect(w.observation).toMatchObject({ price: 23.47, lowestPrice: 14.97, rating: 4.5, reviews: 1284, offerCount: 3 });
    // 15 % × 24.97 = 3.7455; WFS 2 lb → 4.95
    expect(w.fees!.referralFee).toBeCloseTo(3.7455, 10);
    expect(w.fees).toMatchObject({ fulfillmentFee: 4.95, source: "WALMART_RATE_CARD", estimated: true });
  });

  it("LIVE without credentials: channels are UNCONFIGURED and never fall back to sandbox data", async () => {
    const { gateway } = createMarketplaceGateway({ EVOLVIX_MODE: "LIVE" }, { clock: () => DAY2, transport: async () => { throw new Error("no network"); } });
    expect(gateway.status().map((s) => s.mode)).toEqual(["UNCONFIGURED", "UNCONFIGURED", "UNCONFIGURED", "UNCONFIGURED"]);
    const r = await gateway.sync(sandboxListings()[0]!);
    expect(r.observation).toBeNull();
    expect(r.errors[0]!.message).toMatch(/SPAPI_REFRESH_TOKEN_NA/);
  });
});

describe("applyFeeQuotes", () => {
  const quote = (over: Partial<FeeQuote>): FeeQuote => ({
    marketplace: "AMAZON_US", externalId: "B0", price: 24.99, currency: "USD", referralFee: 3.75, referralRate: 3.75 / 24.99,
    fulfillmentFee: 5.31, otherFees: 0, totalFees: 9.06, source: "SP_API_FEES_ESTIMATE", sourceLabel: "SP-API x", version: "v0",
    asOf: "2026-12-06", estimated: false, mode: "SANDBOX", details: [], ...over,
  });

  it("a real quote replaces the input and changes the evaluation", () => {
    const { input, changes } = applyFeeQuotes(SILICONE_CONTAINERS, [quote({})]);
    const us = input.markets.find((m) => m.marketplace === "AMAZON_US")!;
    expect(us).toMatchObject({ fulfillmentFee: 5.31, feeSource: { referral: "SP-API x", fulfillment: "SP-API x" } });
    expect(changes.map((c) => c.field)).toEqual(["referralRate", "fulfillmentFee"]);
    const before = evaluateCandidate(SILICONE_CONTAINERS, { evaluatedAt: DAY2 }).unitEconomics.AMAZON_US!;
    const after = evaluateCandidate(input, { evaluatedAt: DAY2 }).unitEconomics.AMAZON_US!;
    expect(after.fulfillmentFee).toBe(5.31);
    expect(after.feeSources.fulfillment).toBe("SP-API x");
    expect(before.fulfillmentFeeEstimated).toBe(true);
    // Only fees moved: Δprofit = −(ΔFBA + Δreferral + ΔDST + Δreturns cost)
    const dFees = (after.fulfillmentFee - before.fulfillmentFee) + (after.referralFee - before.referralFee)
      + (after.digitalServicesFee - before.digitalServicesFee) + (after.returnsCost - before.returnsCost);
    expect(after.netProfit).toBeCloseTo(before.netProfit - dFees, 10);
    expect(after.landed.total).toBeCloseTo(before.landed.total, 12);
  });

  it("a rate card never overwrites a value typed by a person, but fills blanks and refreshes its own", () => {
    const tiktokTyped = SILICONE_CONTAINERS.markets.find((m) => m.marketplace === "TIKTOK_US")!; // fulfillmentFee 3.58 typed
    const card = quote({ marketplace: "TIKTOK_US", source: "TIKTOK_RATE_CARD", sourceLabel: "Rate card v1", estimated: true, referralRate: 0.08, fulfillmentFee: 9 });
    const r1 = applyFeeQuotes(SILICONE_CONTAINERS, [card]);
    const m1 = r1.input.markets.find((m) => m.marketplace === "TIKTOK_US")!;
    expect(m1.fulfillmentFee).toBe(tiktokTyped.fulfillmentFee);
    expect(m1.referralRate).toBe(0.08); // was blank
    const r2 = applyFeeQuotes(r1.input, [{ ...card, referralRate: 0.06, sourceLabel: "Rate card v2" }]);
    expect(r2.input.markets.find((m) => m.marketplace === "TIKTOK_US")!).toMatchObject({ referralRate: 0.06, feeSource: { referral: "Rate card v2" } });
    // a real quote is never downgraded to a rate card
    const real = applyFeeQuotes(SILICONE_CONTAINERS, [quote({ marketplace: "TIKTOK_US", sourceLabel: "TikTok Shop liquidaciones", referralRate: 0.081, fulfillmentFee: null })]).input;
    const r3 = applyFeeQuotes(real, [{ ...card, referralRate: 0.06 }]);
    expect(r3.changes).toEqual([]);
    expect(r3.input.markets.find((m) => m.marketplace === "TIKTOK_US")!.referralRate).toBe(0.081);
  });

  it("rate cards: no quote for Amazon (SP-API is the source)", () => {
    const l = sandboxListings()[0]!;
    expect(rateCardQuote(l, "SANDBOX")).toBeNull();
  });
});
