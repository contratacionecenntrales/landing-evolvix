import { describe, expect, it } from "vitest";
import { classifyAmazonUsSizeTier, estimateAmazonUsFbaFee } from "../src/finance/fee-schedules/amazon-us-fba.js";
import { amazonUsDimWeightLb, cmToIn, kgToLb, volumeCubicFeet } from "../src/finance/units.js";

describe("unit conversions", () => {
  it("converts exactly", () => {
    expect(cmToIn(2.54)).toBe(1);
    expect(kgToLb(0.45359237)).toBeCloseTo(1, 12);
    expect(volumeCubicFeet({ lengthCm: 30.48, widthCm: 30.48, heightCm: 30.48, weightKg: 1 })).toBeCloseTo(1, 9);
  });
  it("Amazon dim weight = in³ / 139 with 2-inch minimum width/height", () => {
    // 10 × 5 × 1 in → height bumped to 2 → 100 in³ / 139
    const d = { lengthCm: 25.4, widthCm: 12.7, heightCm: 2.54, weightKg: 0.1 };
    expect(amazonUsDimWeightLb(d)).toBeCloseTo(100 / 139, 9);
  });
});

describe("Amazon US size tiers", () => {
  it("small standard: flat & ≤ 16 oz", () => {
    const r = classifyAmazonUsSizeTier({ lengthCm: 18, widthCm: 10, heightCm: 1.5, weightKg: 0.12 });
    expect(r.tier).toBe("SMALL_STANDARD");
    expect(r.shippingWeightLb).toBeCloseTo(kgToLb(0.12)); // unit weight, not dim
  });
  it("large standard when shortest side > 0.75 in", () => {
    expect(classifyAmazonUsSizeTier({ lengthCm: 20, widthCm: 15, heightCm: 8, weightKg: 0.55 }).tier).toBe("LARGE_STANDARD");
  });
  it("large bulky when a side exceeds 18 in but within 59 × 33 × 33 and 50 lb", () => {
    expect(classifyAmazonUsSizeTier({ lengthCm: 60, widthCm: 30, heightCm: 20, weightKg: 4 }).tier).toBe("LARGE_BULKY");
  });
  it("extra-large when billable weight > 50 lb", () => {
    expect(classifyAmazonUsSizeTier({ lengthCm: 68, widthCm: 62, heightCm: 34, weightKg: 16.5 }).tier).toBe("EXTRA_LARGE");
  });
  it("orientation does not matter", () => {
    const a = classifyAmazonUsSizeTier({ lengthCm: 8, widthCm: 20, heightCm: 15, weightKg: 0.55 });
    const b = classifyAmazonUsSizeTier({ lengthCm: 20, widthCm: 15, heightCm: 8, weightKg: 0.55 });
    expect(a).toEqual(b);
  });
});

describe("FBA fee reference schedule", () => {
  it("small standard ≤ 4 oz → $3.15", () => {
    // 0.1 kg = 3.53 oz
    expect(estimateAmazonUsFbaFee({ lengthCm: 18, widthCm: 10, heightCm: 1.5, weightKg: 0.1 }).fee).toBe(3.15);
  });
  it("large standard 19.4 oz → 20 oz bracket $4.99", () => {
    expect(estimateAmazonUsFbaFee({ lengthCm: 20, widthCm: 15, heightCm: 8, weightKg: 0.55 }).fee).toBe(4.99);
  });
  it("large standard > 3 lb → base + $0.08 per 4 oz", () => {
    // 2 kg = 4.409 lb actual; dim = (11.81 × 9.84 × 5.91 in) / 139 = 4.939 lb → billable 4.939 lb = 79.03 oz
    // ceil((79.03 − 48) / 4) = 8 → 6.92 + 8 × 0.08 = 7.56
    const { fee, sizeTier } = estimateAmazonUsFbaFee({ lengthCm: 30, widthCm: 25, heightCm: 15, weightKg: 2 });
    expect(sizeTier.shippingWeightLb).toBeCloseTo(4.939, 3);
    expect(fee).toBeCloseTo(7.56, 10);
  });
  it("large bulky → base + $0.38/lb over first lb", () => {
    // 60×30×20 cm: dim = (23.62×11.81×7.87)/139 = 15.80 lb > 4 kg (8.82 lb) → ceil 16 → 9.61 + 15 × 0.38
    const { fee, sizeTier } = estimateAmazonUsFbaFee({ lengthCm: 60, widthCm: 30, heightCm: 20, weightKg: 4 });
    expect(sizeTier.shippingWeightLb).toBeCloseTo(15.80, 1);
    expect(fee).toBeCloseTo(9.61 + 15 * 0.38, 10);
  });
});
