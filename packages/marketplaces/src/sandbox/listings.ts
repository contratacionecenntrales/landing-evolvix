import type { MarketplaceId } from "@evolvix/gatekeeper";

/** External ids of the SANDBOX candidates' listings (reference ASIN / TikTok product / Walmart item). */
export interface SandboxListing { candidateId: string; marketplace: MarketplaceId; externalId: string }

export const SANDBOX_LISTINGS: SandboxListing[] = [
  { candidateId: "sbx-silicone-containers", marketplace: "AMAZON_US", externalId: "B0C7K2M4QX" },
  { candidateId: "sbx-silicone-containers", marketplace: "AMAZON_DE", externalId: "B0C7K2M4QX" },
  { candidateId: "sbx-silicone-containers", marketplace: "AMAZON_UK", externalId: "B0C7K2M4QX" },
  { candidateId: "sbx-silicone-containers", marketplace: "TIKTOK_US", externalId: "1729587463920817215" },
  { candidateId: "sbx-silicone-containers", marketplace: "WALMART_US", externalId: "5381927460" },
  { candidateId: "sbx-neck-fan", marketplace: "AMAZON_US", externalId: "B0CN7T5VXD" },
  { candidateId: "sbx-office-chair", marketplace: "AMAZON_US", externalId: "B0BZ3QK8RM" },
  { candidateId: "sbx-magnesium-gummies", marketplace: "AMAZON_US", externalId: "B0D2W4H6PJ" },
  { candidateId: "sbx-magnesium-gummies", marketplace: "TIKTOK_US", externalId: "1729601245578934331" },
];
