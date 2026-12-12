import type { MarketplaceId } from "@evolvix/gatekeeper";
import type { ConnectorMode, MarketObservation } from "../types.js";
import type { WalmartSearchItem } from "./client.js";

/** Our reference item (by item id) inside the page-1 search results, plus page-1 offer stats. */
export function walmartObservation(
  marketplace: MarketplaceId, itemId: string, items: WalmartSearchItem[], observedAt: string, mode: ConnectorMode,
): MarketObservation | null {
  const item = items.find((i) => i.itemId === itemId);
  if (!item) return null;
  const prices = items.map((i) => i.price?.amount).filter((p): p is number => typeof p === "number" && p > 0);
  const obs: MarketObservation = {
    marketplace, externalId: itemId, observedAt, source: "WALMART_API", mode, currency: item.price?.currencyUnit ?? "USD",
  };
  if (item.title) obs.title = item.title;
  if (item.brand) obs.brand = item.brand;
  if (item.price) obs.price = item.price.amount;
  if (prices.length) obs.lowestPrice = Math.min(...prices);
  if (item.offerCount !== undefined) obs.offerCount = item.offerCount;
  const rating = Number(item.customerRating);
  if (Number.isFinite(rating) && rating > 0) obs.rating = rating;
  if (item.reviewsCount !== undefined) obs.reviews = item.reviewsCount;
  return obs;
}
