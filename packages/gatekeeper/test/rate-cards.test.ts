import { describe, expect, it } from "vitest";
import {
  WALMART_US_REFERRAL, TIKTOK_SHOP_REFERRAL, estimateWfsFee, referralCategory, referralFeeFor,
} from "../src/finance/fee-schedules/rate-cards.js";
import { computeUnitEconomics } from "../src/finance/unit-economics.js";
import { SANDBOX_FX } from "../src/sandbox/candidates.js";
import { candidate } from "./helpers.js";

describe("referral rate cards", () => {
  it("matches the product category path, falling back to 'Everything else'", () => {
    expect(referralCategory(WALMART_US_REFERRAL, "Home & Kitchen > Food Storage").key).toBe("HOME");
    expect(referralCategory(WALMART_US_REFERRAL, "Health & Household > Vitamins & Dietary Supplements").key).toBe("HEALTH");
    expect(referralCategory(WALMART_US_REFERRAL, "Patio > Hammocks").key).toBe("EVERYTHING_ELSE");
  });

  it("WHOLE tiers apply one rate to the whole price", () => {
    const health = referralCategory(WALMART_US_REFERRAL, "Health");
    // $9.99 ≤ $10 → 8 % × 9.99 = 0.7992
    expect(referralFeeFor(health, 9.99).fee).toBeCloseTo(0.7992, 10);
    // $22.99 > $10 → 15 % × 22.99 = 3.4485
    expect(referralFeeFor(health, 22.99).fee).toBeCloseTo(3.4485, 10);
  });

  it("PORTION tiers split the price across brackets", () => {
    const acc = referralCategory(WALMART_US_REFERRAL, "Electronics Accessories > Cables");
    // $150: 15 % × 100 + 8 % × 50 = 15 + 4 = 19 → effective 12.667 %
    const r = referralFeeFor(acc, 150);
    expect(r.fee).toBeCloseTo(19, 10);
    expect(r.effectiveRate).toBeCloseTo(19 / 150, 10);
  });

  it("TikTok Shop standard commission per region", () => {
    expect(referralFeeFor(referralCategory(TIKTOK_SHOP_REFERRAL.US, "x"), 24.99).effectiveRate).toBe(0.08);
    expect(referralFeeFor(referralCategory(TIKTOK_SHOP_REFERRAL.EU, "x"), 24.99).effectiveRate).toBe(0.09);
  });
});

describe("WFS rate card", () => {
  it("bills the greater of unit and dimensional weight, rounded up to the lb", () => {
    // 20×15×8 cm = 2400 cm³ = 146.46 in³ / 139 = 1.054 lb dim; 0.55 kg = 1.213 lb → ceil 2 lb → $4.95
    const r = estimateWfsFee({ lengthCm: 20, widthCm: 15, heightCm: 8, weightKg: 0.55 }, 24.97);
    expect(r).toMatchObject({ ok: true, fee: 4.95, shippingWeightLb: 2 });
  });
  it("heavy items: base + $0.40 per lb above 4 lb, plus the < $10 surcharge", () => {
    // 4.5 kg = 9.92 lb → 10 lb: 5.75 + 0.40 × 6 = 8.15; price 9.5 → +1.00 = 9.15
    const r = estimateWfsFee({ lengthCm: 30, widthCm: 20, heightCm: 10, weightKg: 4.5 }, 9.5);
    expect(r.ok && r.fee).toBeCloseTo(9.15, 10);
  });
  it("beyond the standard table there is no estimate", () => {
    const r = estimateWfsFee({ lengthCm: 66, widthCm: 66, heightCm: 115, weightKg: 19 }, 149.99);
    expect(r.ok).toBe(false);
  });
});

describe("fee provenance in unit economics", () => {
  it("records the caller's source for each override", () => {
    const c = candidate();
    const m = { ...c.markets[0]!, referralRate: 0.15, fulfillmentFee: 6.1,
      feeSource: { referral: "SP-API getMyFeesEstimate 2026-12-06", fulfillment: "SP-API getMyFeesEstimate 2026-12-06" } };
    const ue = computeUnitEconomics(c.product, c.sourcing, m, SANDBOX_FX);
    expect(ue.feeSources).toEqual({ referral: "SP-API getMyFeesEstimate 2026-12-06", fulfillment: "SP-API getMyFeesEstimate 2026-12-06" });
    expect(ue.assumptions).toContain("Fulfilment fee from SP-API getMyFeesEstimate 2026-12-06");
    expect(ue.fulfillmentFeeEstimated).toBe(false);
  });
  it("marks defaults and the reference schedule when nothing is supplied", () => {
    const c = candidate();
    const { referralRate: _r, fulfillmentFee: _f, feeSource: _s, ...m } = { ...c.markets[0]!, marketplace: "AMAZON_US" as const };
    const ue = computeUnitEconomics(c.product, c.sourcing, m, SANDBOX_FX);
    expect(ue.feeSources.referral).toMatch(/^default/);
    expect(ue.feeSources.fulfillment).toMatch(/^reference schedule/);
  });
});
