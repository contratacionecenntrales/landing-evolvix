import type { MarketplaceId } from "@evolvix/gatekeeper";

export type SpApiRegion = "NA" | "EU";

export const SP_API_ENDPOINTS: Record<SpApiRegion, string> = {
  NA: "https://sellingpartnerapi-na.amazon.com",
  EU: "https://sellingpartnerapi-eu.amazon.com",
};

export const LWA_TOKEN_URL = "https://api.amazon.com/auth/o2/token";

export interface AmazonMarketplace {
  id: string;
  region: SpApiRegion;
  currency: string;
  /** Seller id under which Amazon Retail ("Amazon.com", "Amazon.de"…) sells — config, verify yearly. */
  retailSellerId: string;
}

export const AMAZON_MARKETPLACES: Partial<Record<MarketplaceId, AmazonMarketplace>> = {
  AMAZON_US: { id: "ATVPDKIKX0DER", region: "NA", currency: "USD", retailSellerId: "ATVPDKIKX0DER" },
  AMAZON_UK: { id: "A1F83G8C2ARO7P", region: "EU", currency: "GBP", retailSellerId: "A3P5ROKL5A1OLE" },
  AMAZON_DE: { id: "A1PA6795UKMFR9", region: "EU", currency: "EUR", retailSellerId: "A3JWKAKR8XB7XF" },
  AMAZON_FR: { id: "A13V1IB3VIYZZH", region: "EU", currency: "EUR", retailSellerId: "A1X6FK5RDHNB96" },
  AMAZON_IT: { id: "APJ6JRA9NG5V4", region: "EU", currency: "EUR", retailSellerId: "A11IL2PNWYJU7H" },
  AMAZON_ES: { id: "A1RKKUPIHCS9HS", region: "EU", currency: "EUR", retailSellerId: "A1AT7YVPFBWXBL" },
  /** Portugal is served by amazon.es (same SP-API marketplace); only the VAT differs (Gatekeeper profile). */
  AMAZON_PT: { id: "A1RKKUPIHCS9HS", region: "EU", currency: "EUR", retailSellerId: "A1AT7YVPFBWXBL" },
};

export function amazonMarketplace(m: MarketplaceId): AmazonMarketplace {
  const a = AMAZON_MARKETPLACES[m];
  if (!a) throw new Error(`${m} no es un marketplace de Amazon`);
  return a;
}
