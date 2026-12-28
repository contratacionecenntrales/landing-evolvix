import type { Dimensions } from "../units.js";
import { kgToLb, volumeCm3 } from "../units.js";
import type { MarketplaceId } from "../../types.js";

/**
 * Published commission & fulfilment rate cards for channels WITHOUT a fee-estimate API
 * (Walmart Marketplace, TikTok Shop). Amazon is not here: its real fees come from SP-API
 * `getMyFeesEstimate` (see @evolvix/marketplaces) and fall back to `amazon-us-fba.ts`.
 *
 * Versioned configuration, never logic: every quote built from a card carries `version` and
 * `estimated: true`. Values transcribed from the Seller Center rate cards as of `asOf`; review them
 * whenever the marketplace announces a change and bump the version.
 */
export interface ReferralTier {
  /** Inclusive upper bound of the price (or price portion) this rate applies to; null = no bound. */
  upTo: number | null;
  rate: number;
}

export interface ReferralCategory {
  key: string;
  label: string;
  /** Lower-case fragments matched against the product category path. */
  match: string[];
  /**
   * WHOLE: the first tier whose `upTo` ≥ price applies to the whole price (Walmart "8 % if ≤ $10").
   * PORTION: each tier applies to the slice of the price inside it (Walmart electronics accessories).
   */
  mode: "WHOLE" | "PORTION";
  tiers: ReferralTier[];
}

export interface ReferralRateCard {
  version: string;
  asOf: string;
  marketplaces: MarketplaceId[];
  categories: ReferralCategory[];
  /** Category used when nothing matches ("Everything else"). */
  fallback: ReferralCategory;
}

const flat = (key: string, label: string, match: string[], rate: number): ReferralCategory => ({
  key, label, match, mode: "WHOLE", tiers: [{ upTo: null, rate }],
});
const lowPrice = (key: string, label: string, match: string[]): ReferralCategory => ({
  key, label, match, mode: "WHOLE", tiers: [{ upTo: 10, rate: 0.08 }, { upTo: null, rate: 0.15 }],
});

export const WALMART_US_REFERRAL: ReferralRateCard = {
  version: "walmart-us-referral-2025.1",
  asOf: "2025-01-15",
  marketplaces: ["WALMART_US"],
  categories: [
    lowPrice("BEAUTY", "Beauty", ["beauty", "cosmetic", "skin care"]),
    lowPrice("HEALTH", "Health & Personal Care", ["health", "vitamin", "supplement", "personal care"]),
    lowPrice("BABY", "Baby", ["baby"]),
    lowPrice("GROCERY", "Grocery", ["grocery", "gourmet"]),
    flat("PERSONAL_COMPUTERS", "Personal Computers", ["computers > laptops", "personal computers"], 0.06),
    flat("CONSUMER_ELECTRONICS", "Consumer Electronics", ["consumer electronics", "television", "camera"], 0.08),
    {
      key: "ELECTRONICS_ACCESSORIES", label: "Electronics Accessories", match: ["electronics accessories", "cell phone accessories"],
      mode: "PORTION", tiers: [{ upTo: 100, rate: 0.15 }, { upTo: null, rate: 0.08 }],
    },
    flat("AUTOMOTIVE", "Automotive & Powersports", ["automotive"], 0.12),
    flat("HOME", "Home & Garden / Kitchen", ["home & kitchen", "home & garden", "kitchen", "furniture"], 0.15),
    flat("OFFICE", "Office Products", ["office"], 0.15),
  ],
  fallback: flat("EVERYTHING_ELSE", "Everything Else", [], 0.15),
};

export const TIKTOK_SHOP_REFERRAL: Record<"US" | "UK" | "EU", ReferralRateCard> = {
  US: {
    version: "tiktok-us-referral-2024.4", asOf: "2024-04-01", marketplaces: ["TIKTOK_US"],
    categories: [], fallback: flat("STANDARD", "Standard referral fee", [], 0.08),
  },
  UK: {
    version: "tiktok-uk-referral-2024.8", asOf: "2024-08-01", marketplaces: ["TIKTOK_UK"],
    categories: [], fallback: flat("STANDARD", "Standard commission", [], 0.09),
  },
  EU: {
    version: "tiktok-eu-referral-2025.3", asOf: "2025-03-31",
    marketplaces: ["TIKTOK_DE", "TIKTOK_FR", "TIKTOK_IT", "TIKTOK_ES"],
    categories: [], fallback: flat("STANDARD", "Standard commission", [], 0.09),
  },
};

export function referralCategory(card: ReferralRateCard, categoryPath: string): ReferralCategory {
  const path = categoryPath.toLowerCase();
  return card.categories.find((c) => c.match.some((m) => path.includes(m))) ?? card.fallback;
}

/**
 * Referral fee for a price under a category.
 * WHOLE  → rate of the first tier with price ≤ upTo, applied to the whole price.
 * PORTION → Σ rate_i × (min(price, upTo_i) − lower_i)⁺.
 */
export function referralFeeFor(category: ReferralCategory, price: number): { fee: number; effectiveRate: number } {
  let fee = 0;
  if (category.mode === "WHOLE") {
    const tier = category.tiers.find((t) => t.upTo === null || price <= t.upTo) ?? category.tiers[category.tiers.length - 1]!;
    fee = tier.rate * price;
  } else {
    let lower = 0;
    for (const t of category.tiers) {
      const upper = t.upTo ?? Number.POSITIVE_INFINITY;
      if (price > lower) fee += t.rate * (Math.min(price, upper) - lower);
      lower = upper;
    }
  }
  return { fee, effectiveRate: price > 0 ? fee / price : 0 };
}

/**
 * Walmart Fulfillment Services (WFS) — standard items, non-apparel, non-hazmat, price ≥ $10.
 * Shipping weight = max(unit weight, dimensional weight with divisor 139 in³/lb), rounded UP to the lb.
 */
export interface WfsRateCard {
  version: string;
  asOf: string;
  dimDivisorIn3PerLb: number;
  /** [max shipping weight lb (inclusive), fee USD] */
  brackets: ReadonlyArray<readonly [number, number]>;
  /** Above the last bracket and up to `maxStandardLb`: base + perLb × (lb − overLb). */
  heavy: { maxLb: number; base: number; perLb: number; overLb: number };
  /** Surcharge when the item sells below $10. */
  lowPriceSurcharge: { below: number; amount: number };
}

export const WALMART_WFS: WfsRateCard = {
  version: "walmart-wfs-2025.1",
  asOf: "2025-01-15",
  dimDivisorIn3PerLb: 139,
  brackets: [[1, 3.45], [2, 4.95], [3, 5.45], [4, 5.75]],
  heavy: { maxLb: 20, base: 5.75, perLb: 0.4, overLb: 4 },
  lowPriceSurcharge: { below: 10, amount: 1 },
};

export type WfsFee =
  | { ok: true; fee: number; shippingWeightLb: number; card: string }
  | { ok: false; reason: string; shippingWeightLb: number; card: string };

export function estimateWfsFee(d: Dimensions, price: number, card: WfsRateCard = WALMART_WFS): WfsFee {
  const volumeIn3 = volumeCm3(d) / 2.54 ** 3;
  const shippingWeightLb = Math.ceil(Math.max(kgToLb(d.weightKg), volumeIn3 / card.dimDivisorIn3PerLb));
  const surcharge = price < card.lowPriceSurcharge.below ? card.lowPriceSurcharge.amount : 0;
  const bracket = card.brackets.find(([max]) => shippingWeightLb <= max);
  if (bracket) return { ok: true, fee: bracket[1] + surcharge, shippingWeightLb, card: card.version };
  if (shippingWeightLb <= card.heavy.maxLb) {
    const fee = card.heavy.base + card.heavy.perLb * (shippingWeightLb - card.heavy.overLb) + surcharge;
    return { ok: true, fee, shippingWeightLb, card: card.version };
  }
  return { ok: false, reason: `peso de envío ${shippingWeightLb} lb fuera de la tabla estándar WFS`, shippingWeightLb, card: card.version };
}
