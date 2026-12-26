import { evaluateCandidate, SANDBOX_CANDIDATES } from "@evolvix/gatekeeper";
import { InMemoryJarvisData } from "@evolvix/jarvis";
import { createMarketplaceGateway, SANDBOX_LISTINGS, type ListingRef } from "@evolvix/marketplaces";
import { InAppOnlyNotifier, MemoryOpsStore, OpsService, type Notifier, type PortfolioWatchPort } from "../src/index.js";

export const DAY1 = new Date("2026-12-05T08:00:00Z");
export const DAY2 = new Date("2026-12-06T08:00:00Z");

export async function sandboxOps(opts: { notifier?: Notifier; portfolio?: PortfolioWatchPort } = {}) {
  const listings: ListingRef[] = SANDBOX_LISTINGS.map((l, i) => {
    const c = SANDBOX_CANDIDATES.find((x) => x.id === l.candidateId)!;
    return {
      listingId: `lst_${String(i).padStart(2, "0")}`, productId: c.id, productName: c.product.name, marketplace: l.marketplace,
      externalId: l.externalId, sellingPrice: c.markets.find((m) => m.marketplace === l.marketplace)!.sellingPrice,
      categoryPath: c.product.category, dimensions: c.product.dimensions,
    };
  });
  const store = new MemoryOpsStore(listings);
  const seedAt = new Date("2026-12-04T08:00:00Z");
  for (const c of SANDBOX_CANDIDATES) store.addEvaluation(c.id, c.product.name, c, evaluateCandidate(c, { evaluatedAt: seedAt }));
  const clock = { now: DAY1 };
  const ops = new OpsService({
    store, clock: () => clock.now, data: await InMemoryJarvisData.sandbox(DAY1),
    gateway: () => createMarketplaceGateway({}, { clock: () => clock.now }).gateway,
    notifier: opts.notifier ?? new InAppOnlyNotifier("test"),
    ...(opts.portfolio ? { portfolio: opts.portfolio } : {}),
  });
  return { ops, store, clock, listings };
}
