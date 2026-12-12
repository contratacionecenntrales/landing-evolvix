import { describe, expect, it } from "vitest";
import { convert } from "../src/finance/fx.js";
import { computeLandedCost, freightPerUnit } from "../src/finance/landed-cost.js";
import { computeUnitEconomics } from "../src/finance/unit-economics.js";
import { SANDBOX_FX } from "../src/sandbox/candidates.js";
import type { MarketEconomicsInput } from "../src/types.js";
import { candidate } from "./helpers.js";

describe("fx", () => {
  it("converts through USD", () => {
    expect(convert(100, "USD", "EUR", SANDBOX_FX)).toBeCloseTo(92);
    expect(convert(7.2, "CNY", "USD", SANDBOX_FX)).toBeCloseTo(1);
    expect(convert(92, "EUR", "GBP", SANDBOX_FX)).toBeCloseTo(79);
  });
  it("fails on invalid rates", () => {
    expect(() => convert(1, "USD", "EUR", { ...SANDBOX_FX, EUR: 0 })).toThrow();
  });
});

describe("freight per unit", () => {
  const c = candidate();
  it("sea uses W/M: max(CBM, kg/1000) × rate", () => {
    // 20×15×8 = 2400 cm³ = 0.0024 CBM; 0.55 kg / 1000 = 0.00055 → 0.0024 × 120 = 0.288
    const f = freightPerUnit(c.product, c.sourcing.freight!);
    expect(f.chargeableBasis).toBe("CBM");
    expect(f.cost).toBeCloseTo(0.288, 10);
  });
  it("dense cargo on sea is charged by weight", () => {
    const heavy = { ...c.product, dimensions: { lengthCm: 10, widthCm: 10, heightCm: 10, weightKg: 5 } };
    // 0.001 CBM vs 5/1000 = 0.005 → 0.005 × 120 = 0.6
    expect(freightPerUnit(heavy, c.sourcing.freight!).cost).toBeCloseTo(0.6, 10);
  });
  it("air uses max(actual, volume/6000) kg; express /5000", () => {
    const q = { ...c.sourcing.freight!, mode: "AIR" as const, ratePerKg: 6 };
    // 2400/6000 = 0.4 kg < 0.55 actual → 0.55 × 6 = 3.3
    expect(freightPerUnit(c.product, q).cost).toBeCloseTo(3.3, 10);
    const light = { ...c.product, dimensions: { ...c.product.dimensions, weightKg: 0.2 } };
    // express: 2400/5000 = 0.48 kg > 0.2 → 0.48 × 6 = 2.88
    expect(freightPerUnit(light, { ...q, mode: "EXPRESS" }).cost).toBeCloseTo(2.88, 10);
  });
});

describe("landed cost", () => {
  const c = candidate();
  const us = c.markets.find((m) => m.marketplace === "AMAZON_US")!;

  it("US FOB sea: duty on FOB value + MPF (min per entry) + HMF", () => {
    const l = computeLandedCost(c.product, c.sourcing, us, "US", "USD", 0, c.fx);
    expect(l.goods).toBe(3.1);
    expect(l.freight).toBeCloseTo(0.288, 10);
    expect(l.fixedShipmentCosts).toBeCloseTo(1200 / 2000, 10); // 0.6
    expect(l.insurance).toBeCloseTo(0.004 * (3.1 + 0.288), 10); // 0.013552
    expect(l.customsValue).toBe(3.1); // freight excluded in US
    expect(l.duty).toBeCloseTo(0.034 * 3.1, 10); // 0.1054
    expect(l.additionalTariff).toBeCloseTo(0.25 * 3.1, 10); // 0.775
    // Entry value 6200 × 0.3464 % = 21.48 < $32.71 minimum → 32.71 / 2000 units
    expect(l.mpf).toBeCloseTo(32.71 / 2000, 10);
    expect(l.hmf).toBeCloseTo(0.00125 * 3.1, 10);
    expect(l.total).toBeCloseTo(
      3.1 + 0.288 + 0.6 + 0.013552 + 0.1054 + 0.775 + 32.71 / 2000 + 0.003875 + 0.25 + 0.3, 10,
    ); // = 5.452182
    expect(l.importVatRecoverable).toBe(0);
  });

  it("MPF is capped at the per-entry maximum", () => {
    const big = { ...c.sourcing, unitCost: 100, unitsPerShipment: 5000 };
    const l = computeLandedCost(c.product, big, us, "US", "USD", 0, c.fx);
    // 500 000 × 0.3464 % = 1732 > 634.62 cap
    expect(l.mpf).toBeCloseTo(634.62 / 5000, 10);
  });

  it("no HMF on air shipments", () => {
    const air = { ...c.sourcing, freight: { ...c.sourcing.freight!, mode: "AIR" as const, ratePerKg: 6 } };
    expect(computeLandedCost(c.product, air, us, "US", "USD", 0, c.fx).hmf).toBe(0);
  });

  it("EU: duty on CIF value, import VAT reported as recoverable (not in total)", () => {
    const de = c.markets.find((m) => m.marketplace === "AMAZON_DE")!;
    const l = computeLandedCost(c.product, c.sourcing, de, "EU", "EUR", 0.19, c.fx);
    const goods = 3.1 * 0.92;
    const freight = 0.288 * 0.92;
    const ins = 0.004 * (goods + freight);
    const cif = goods + freight + ins;
    expect(l.customsValue).toBeCloseTo(cif, 10);
    expect(l.duty).toBeCloseTo(0.065 * cif, 10);
    expect(l.mpf).toBe(0);
    expect(l.importVatRecoverable).toBeCloseTo(0.19 * (cif + 0.065 * cif), 10);
    expect(l.total).toBeCloseTo(cif + 0.065 * cif + (1200 * 0.92) / 2000 + 0.25 * 0.92 + 0.25, 10);
  });

  it("DDP: supplier price includes freight & duty", () => {
    const ddp = { ...c.sourcing, incoterm: "DDP" as const, ddpTransitDays: 12, unitCost: 4.5 };
    const l = computeLandedCost(c.product, ddp, us, "US", "USD", 0, c.fx);
    expect(l.total).toBeCloseTo(4.5 + 0.25 + 0.3, 10);
    expect(l.duty + l.freight + l.mpf).toBe(0);
    expect(l.transitDays).toBe(12);
  });
});

describe("unit economics — Amazon US (hand-computed)", () => {
  const c = candidate();
  const ue = computeUnitEconomics(c.product, c.sourcing, c.markets[0]!, c.fx);
  // R = 24.99 (no VAT) · referral F = 15 % × 24.99 = 3.7485 · FBA = 4.99 (19.4 oz large standard)
  // storage = 0.084755 ft³ × 1.185 × 2 months = 0.200870
  // landed L = 5.452182 · admin A = min(5, 0.2 × 3.7485) = 0.7497
  // returns = 0.04 × (24.99 − 3.7485 + 0.7497 − 0.5 × 5.452182) = 0.770604
  // profit = 24.99 − 3.7485 − 4.99 − 0.200870 − 0.770604 − 5.452182 = 9.827844
  it("matches the manual calculation", () => {
    expect(ue.netRevenue).toBe(24.99);
    expect(ue.referralFee).toBeCloseTo(3.7485, 10);
    expect(ue.fulfillmentFee).toBe(4.99);
    expect(ue.fulfillmentFeeEstimated).toBe(true);
    expect(ue.storageCost).toBeCloseTo((2400 / 28316.846592) * 1.185 * 2, 10);
    expect(ue.landed.total).toBeCloseTo(5.452182, 6);
    expect(ue.returnsCost).toBeCloseTo(0.04 * (24.99 - 3.7485 + 0.7497 - 0.5 * 5.452182), 6);
    expect(ue.netProfit).toBeCloseTo(9.827844, 5);
    expect(ue.netMargin).toBeCloseTo(9.827844 / 24.99, 6);
    expect(ue.roi).toBeCloseTo(9.827844 / 5.452182, 6);
    expect(ue.breakEvenAcos).toBeCloseTo(9.827844 / 24.99, 6);
    expect(ue.complete).toBe(true);
  });

  it("profit identity: revenue − Σ costs", () => {
    const sumCosts = ue.referralFee + ue.digitalServicesFee + ue.fulfillmentFee + ue.storageCost +
      ue.affiliateCost + ue.returnsCost + ue.landed.total;
    expect(ue.netRevenue - sumCosts).toBeCloseTo(ue.netProfit, 10);
  });

  it("returns model equals explicit expectation over returned / kept orders", () => {
    const r = 0.04, u = 0.5, R = ue.netRevenue, F = ue.referralFee, A = 0.2 * F, L = ue.landed.total;
    const expected = (1 - r) * R - ((1 - r) * F + r * A) - ue.fulfillmentFee - (L - r * (1 - u) * L) - ue.storageCost;
    expect(ue.netProfit).toBeCloseTo(expected, 10);
  });

  it("SP-API fee overrides the reference schedule", () => {
    const m: MarketEconomicsInput = { ...c.markets[0]!, fulfillmentFee: 5.5 };
    const o = computeUnitEconomics(c.product, c.sourcing, m, c.fx);
    expect(o.fulfillmentFee).toBe(5.5);
    expect(o.fulfillmentFeeEstimated).toBe(false);
    expect(o.netProfit).toBeCloseTo(ue.netProfit - 0.51, 10);
  });

  it("minimum referral fee applies on very cheap items", () => {
    const m: MarketEconomicsInput = { ...c.markets[0]!, sellingPrice: 1.5 };
    expect(computeUnitEconomics(c.product, c.sourcing, m, c.fx).referralFee).toBe(0.3);
  });
});

describe("unit economics — EU / TikTok specifics", () => {
  const c = candidate();
  it("EU price includes VAT; referral on VAT-inclusive price; DST on fees", () => {
    const fr: MarketEconomicsInput = { ...c.markets.find((m) => m.marketplace === "AMAZON_DE")!, marketplace: "AMAZON_FR" };
    const ue = computeUnitEconomics(c.product, c.sourcing, fr, c.fx);
    expect(ue.vatRate).toBe(0.2);
    expect(ue.netRevenue).toBeCloseTo(26.99 / 1.2, 10);
    expect(ue.vatAmount).toBeCloseTo(26.99 - 26.99 / 1.2, 10);
    expect(ue.referralFee).toBeCloseTo(0.15 * 26.99, 10);
    expect(ue.digitalServicesFee).toBeCloseTo(0.03 * (0.15 * 26.99 + 4.2), 10);
    expect(ue.currency).toBe("EUR");
  });
  it("explicit reduced VAT rate (e.g. supplements DE 7 %) is honoured", () => {
    const de: MarketEconomicsInput = { ...c.markets.find((m) => m.marketplace === "AMAZON_DE")!, vatRate: 0.07 };
    expect(computeUnitEconomics(c.product, c.sourcing, de, c.fx).netRevenue).toBeCloseTo(26.99 / 1.07, 10);
  });
  it("TikTok affiliate cost = rate × share × R × (1 − returns)", () => {
    const tt = c.markets.find((m) => m.marketplace === "TIKTOK_US")!;
    const ue = computeUnitEconomics(c.product, c.sourcing, tt, c.fx);
    expect(ue.affiliateCost).toBeCloseTo(0.18 * 0.6 * 24.99 * (1 - 0.06), 10);
    expect(ue.referralFee).toBeCloseTo(0.08 * 24.99, 10);
  });
  it("TikTok defaults are applied and declared as assumptions", () => {
    const tt: MarketEconomicsInput = { ...c.markets.find((m) => m.marketplace === "TIKTOK_US")! };
    delete tt.affiliateCommissionRate;
    delete tt.affiliateOrderShare;
    const ue = computeUnitEconomics(c.product, c.sourcing, tt, c.fx);
    expect(ue.affiliateCost).toBeCloseTo(0.15 * 0.5 * 24.99 * 0.94, 10);
    expect(ue.assumptions.some((a) => a.includes("Affiliate commission default"))).toBe(true);
  });
  it("missing fulfilment fee outside Amazon US marks the market incomplete", () => {
    const wm: MarketEconomicsInput = { ...c.markets.find((m) => m.marketplace === "WALMART_US")! };
    delete wm.fulfillmentFee;
    const ue = computeUnitEconomics(c.product, c.sourcing, wm, c.fx);
    expect(ue.complete).toBe(false);
    expect(ue.missing).toEqual(["fulfillmentFee"]);
  });
});
