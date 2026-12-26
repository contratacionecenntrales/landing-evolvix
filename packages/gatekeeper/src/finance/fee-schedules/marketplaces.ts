import type { Channel, Currency, MarketplaceId, Region } from "../../types.js";

/**
 * Static marketplace profile & default fee parameters.
 *
 * ⚠️ These are REFERENCE defaults (as-of date below) used only when the caller does not supply
 * a real value (SP-API Product Fees, Walmart/TikTok rate cards). Every default that is used is
 * reported in `UnitEconomics.assumptions`. Review quarterly.
 */
export const FEE_SCHEDULE_AS_OF = "2025-reference";

export interface MarketplaceProfile {
  id: MarketplaceId;
  channel: Channel;
  region: Region;
  currency: Currency;
  /** Standard VAT rate applied to consumer prices (0 for US — sales tax is marketplace-collected). */
  vatRate: number;
  /** Default referral / commission rate (category-dependent: always prefer an override). */
  defaultReferralRate: number;
  /** Per-item minimum referral fee, local currency. */
  minReferralFee: number;
  /** Amazon "Digital Services Fee" surcharge on seller fees in some countries. */
  digitalServicesFeeRate: number;
  /** Refund administration fee = min(cap, rate × referral fee). */
  refundAdminFeeRate: number;
  refundAdminFeeCap: number;
}

const amazonEu = (
  id: MarketplaceId, vatRate: number, dst: number,
): MarketplaceProfile => ({
  id, channel: "AMAZON", region: "EU", currency: "EUR", vatRate,
  defaultReferralRate: 0.15, minReferralFee: 0.3, digitalServicesFeeRate: dst,
  refundAdminFeeRate: 0.2, refundAdminFeeCap: 5,
});

const tiktok = (id: MarketplaceId, region: Region, currency: Currency, vatRate: number): MarketplaceProfile => ({
  id, channel: "TIKTOK", region, currency, vatRate,
  defaultReferralRate: region === "US" ? 0.08 : 0.09,
  minReferralFee: 0, digitalServicesFeeRate: 0, refundAdminFeeRate: 0, refundAdminFeeCap: 0,
});

export const MARKETPLACE_PROFILES: Record<MarketplaceId, MarketplaceProfile> = {
  AMAZON_US: {
    id: "AMAZON_US", channel: "AMAZON", region: "US", currency: "USD", vatRate: 0,
    defaultReferralRate: 0.15, minReferralFee: 0.3, digitalServicesFeeRate: 0,
    refundAdminFeeRate: 0.2, refundAdminFeeCap: 5,
  },
  AMAZON_UK: {
    id: "AMAZON_UK", channel: "AMAZON", region: "UK", currency: "GBP", vatRate: 0.2,
    defaultReferralRate: 0.15, minReferralFee: 0.25, digitalServicesFeeRate: 0.02,
    refundAdminFeeRate: 0.2, refundAdminFeeCap: 5,
  },
  AMAZON_DE: amazonEu("AMAZON_DE", 0.19, 0),
  AMAZON_FR: amazonEu("AMAZON_FR", 0.2, 0.03),
  AMAZON_IT: amazonEu("AMAZON_IT", 0.22, 0.03),
  AMAZON_ES: amazonEu("AMAZON_ES", 0.21, 0.03),
  /** Sales to Portugal on amazon.es: Amazon.es fees (Spanish DST on them) and the Portuguese standard VAT (OSS, destination). */
  AMAZON_PT: amazonEu("AMAZON_PT", 0.23, 0.03),
  TIKTOK_US: tiktok("TIKTOK_US", "US", "USD", 0),
  TIKTOK_UK: tiktok("TIKTOK_UK", "UK", "GBP", 0.2),
  TIKTOK_DE: tiktok("TIKTOK_DE", "EU", "EUR", 0.19),
  TIKTOK_FR: tiktok("TIKTOK_FR", "EU", "EUR", 0.2),
  TIKTOK_IT: tiktok("TIKTOK_IT", "EU", "EUR", 0.22),
  TIKTOK_ES: tiktok("TIKTOK_ES", "EU", "EUR", 0.21),
  WALMART_US: {
    id: "WALMART_US", channel: "WALMART", region: "US", currency: "USD", vatRate: 0,
    defaultReferralRate: 0.15, minReferralFee: 0, digitalServicesFeeRate: 0,
    refundAdminFeeRate: 0, refundAdminFeeCap: 0,
  },
};

/**
 * US Customs Merchandise Processing Fee (formal entry) & Harbor Maintenance Fee.
 * MPF min/max are adjusted every US fiscal year — reference FY2025 values.
 */
export const US_CUSTOMS = {
  mpfRate: 0.003464,
  mpfMinPerEntry: 32.71,
  mpfMaxPerEntry: 634.62,
  /** HMF applies to ocean shipments only. */
  hmfRate: 0.00125,
} as const;
