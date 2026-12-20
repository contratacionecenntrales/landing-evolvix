/**
 * Mercados · facts per market for the switcher and the markets overview (exact counts from the tables).
 * Reads only; a market filters what is shown, it never changes data.
 */
import type { PrismaClient } from "@prisma/client";
import { marketCards, type MarketSpace } from "@evolvix/ops";
import { getPrisma } from "./client.js";

export function createMarketsRuntime(opts: { db?: PrismaClient } = {}) {
  const db = opts.db ?? getPrisma();

  async function facts() {
    const [niches, products, alerts, launches] = await Promise.all([
      db.researchProject.findMany({ select: { marketplace: true } }),
      db.product.findMany({
        select: {
          primaryMarketplace: true, stage: true, listings: { select: { marketplace: true } },
          evaluations: { orderBy: { evaluatedAt: "desc" }, take: 1, select: { verdict: true, totalScore: true } },
        },
      }),
      db.alert.findMany({ where: { status: { in: ["OPEN", "ACKNOWLEDGED"] } }, select: { marketplace: true, severity: true, product: { select: { primaryMarketplace: true } } } }),
      db.launchTracking.findMany({ where: { active: true }, select: { marketplace: true } }),
    ]);
    return {
      niches,
      products: products.map((p) => ({
        primaryMarketplace: p.primaryMarketplace, stage: p.stage, listings: p.listings,
        verdict: p.evaluations[0]?.verdict ?? null, score: p.evaluations[0] ? Number(p.evaluations[0].totalScore) : null,
      })),
      alerts: alerts.map((a) => ({ marketplace: a.marketplace, severity: a.severity, productMarketplace: a.product.primaryMarketplace })),
      launches,
    };
  }

  return {
    facts,
    /** One card per market the user may open. */
    async cards(spaces: readonly MarketSpace[]) { return marketCards(spaces, await facts()); },
  };
}

export type MarketsRuntime = ReturnType<typeof createMarketsRuntime>;
