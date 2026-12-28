import { amazonUsDimWeightLb, cmToIn, kgToLb, lbToOz, sortedSidesCm, type Dimensions } from "../units.js";

/**
 * Amazon US FBA size tiers & fulfilment fee schedule (standard, non-apparel, non-dangerous goods).
 * ⚠️ REFERENCE values for items priced $10–$50; Amazon applies price-band adjustments outside that
 * band and revises rates yearly. A fee from SP-API `getMyFeesEstimate` always overrides this.
 */
export const AMAZON_US_FBA_AS_OF = "2025-reference";

export type SizeTier = "SMALL_STANDARD" | "LARGE_STANDARD" | "LARGE_BULKY" | "EXTRA_LARGE";

export interface SizeTierResult {
  tier: SizeTier;
  unitWeightLb: number;
  dimWeightLb: number;
  /** Weight Amazon bills on (unit weight for small standard, else max(unit, dim)). */
  shippingWeightLb: number;
  sidesIn: [number, number, number];
  lengthPlusGirthIn: number;
}

export function classifyAmazonUsSizeTier(d: Dimensions): SizeTierResult {
  const sidesIn = sortedSidesCm(d).map(cmToIn) as [number, number, number];
  const [l, m, s] = sidesIn;
  const unitWeightLb = kgToLb(d.weightKg);
  const dimWeightLb = amazonUsDimWeightLb(d);
  const lengthPlusGirthIn = l + 2 * (m + s);

  let tier: SizeTier;
  if (l <= 15 && m <= 12 && s <= 0.75 && lbToOz(unitWeightLb) <= 16) tier = "SMALL_STANDARD";
  else if (l <= 18 && m <= 14 && s <= 8 && Math.max(unitWeightLb, dimWeightLb) <= 20) tier = "LARGE_STANDARD";
  else if (l <= 59 && m <= 33 && s <= 33 && lengthPlusGirthIn <= 130 && Math.max(unitWeightLb, dimWeightLb) <= 50)
    tier = "LARGE_BULKY";
  else tier = "EXTRA_LARGE";

  const shippingWeightLb = tier === "SMALL_STANDARD" ? unitWeightLb : Math.max(unitWeightLb, dimWeightLb);
  return { tier, unitWeightLb, dimWeightLb, shippingWeightLb, sidesIn, lengthPlusGirthIn };
}

/** [max shipping weight in oz, fee in USD] — inclusive upper bounds. */
const SMALL_STANDARD: ReadonlyArray<readonly [number, number]> = [
  [2, 3.06], [4, 3.15], [6, 3.24], [8, 3.33], [10, 3.43], [12, 3.53], [14, 3.6], [16, 3.65],
];
const LARGE_STANDARD_UP_TO_3LB: ReadonlyArray<readonly [number, number]> = [
  [4, 3.68], [8, 3.9], [12, 4.15], [16, 4.55], [20, 4.99], [24, 5.37], [28, 5.52], [32, 5.77],
  [36, 5.87], [40, 6.05], [44, 6.21], [48, 6.62],
];
const LARGE_STANDARD_3LB_BASE = 6.92;
const LARGE_STANDARD_PER_4OZ_OVER_3LB = 0.08;
const LARGE_BULKY_BASE = 9.61;
const LARGE_BULKY_PER_LB_OVER_1 = 0.38;
const EXTRA_LARGE_BASE = 26.33;
const EXTRA_LARGE_PER_LB_OVER_1 = 0.38;

export function estimateAmazonUsFbaFee(d: Dimensions): { fee: number; sizeTier: SizeTierResult } {
  const sizeTier = classifyAmazonUsSizeTier(d);
  const oz = lbToOz(sizeTier.shippingWeightLb);
  const lb = sizeTier.shippingWeightLb;
  let fee: number;
  switch (sizeTier.tier) {
    case "SMALL_STANDARD":
      fee = bracket(SMALL_STANDARD, oz);
      break;
    case "LARGE_STANDARD":
      fee = oz <= 48
        ? bracket(LARGE_STANDARD_UP_TO_3LB, oz)
        : LARGE_STANDARD_3LB_BASE + Math.ceil((oz - 48) / 4) * LARGE_STANDARD_PER_4OZ_OVER_3LB;
      break;
    case "LARGE_BULKY":
      fee = LARGE_BULKY_BASE + Math.max(0, Math.ceil(lb) - 1) * LARGE_BULKY_PER_LB_OVER_1;
      break;
    case "EXTRA_LARGE":
      fee = EXTRA_LARGE_BASE + Math.max(0, Math.ceil(lb) - 1) * EXTRA_LARGE_PER_LB_OVER_1;
      break;
  }
  return { fee, sizeTier };
}

function bracket(table: ReadonlyArray<readonly [number, number]>, oz: number): number {
  for (const [maxOz, fee] of table) if (oz <= maxOz) return fee;
  return table[table.length - 1]![1];
}

/**
 * Monthly storage per cubic foot (standard-size). Jan–Sep $0.78, Oct–Dec $2.40.
 * We use the 12-month weighted average: (9 × 0.78 + 3 × 2.40) / 12 = 1.185.
 */
export const AMAZON_US_STORAGE_PER_CUFT_MONTH = (9 * 0.78 + 3 * 2.4) / 12;
