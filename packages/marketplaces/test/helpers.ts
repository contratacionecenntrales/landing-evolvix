import { SANDBOX_CANDIDATES } from "@evolvix/gatekeeper";
import { SANDBOX_LISTINGS, type ListingRef } from "../src/index.js";

export const DAY1 = new Date("2026-12-05T08:00:00Z");
export const DAY2 = new Date("2026-12-06T08:00:00Z");

/** ListingRefs of the SANDBOX candidates, as the sync job builds them from MarketListing rows. */
export function sandboxListings(): ListingRef[] {
  return SANDBOX_LISTINGS.map((l, i) => {
    const c = SANDBOX_CANDIDATES.find((x) => x.id === l.candidateId)!;
    const m = c.markets.find((x) => x.marketplace === l.marketplace)!;
    return {
      listingId: `lst_${i}`, productId: c.id, productName: c.product.name, marketplace: l.marketplace, externalId: l.externalId,
      sellingPrice: m.sellingPrice, categoryPath: c.product.category, dimensions: c.product.dimensions,
    };
  });
}
