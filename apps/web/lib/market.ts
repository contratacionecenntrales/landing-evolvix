import "server-only";
/**
 * Mercados · the market in force for this request: the one chosen in the switcher (cookie) if this user may open it,
 * otherwise their first allowed market. A restricted user can never see another country by editing the cookie.
 */
import { cookies } from "next/headers";
import { allowedMarkets, inMarket, marketFilter, productInMarket, resolveMarket, type MarketSpace } from "@evolvix/ops";
import type { Marketplace } from "@prisma/client";
import { sessionUser } from "./guard";
import { MARKET_COOKIE } from "./market-cookie";

export interface MarketContext {
  space: MarketSpace;
  allowed: MarketSpace[];
  /** Marketplaces to filter by; null in the global view. */
  filter: Marketplace[] | null;
  global: boolean;
}

export async function currentMarket(): Promise<MarketContext> {
  const user = await sessionUser();
  const allowed = allowedMarkets({ role: user?.role ?? "VIEWER", markets: user?.markets ?? [] });
  const space = resolveMarket((await cookies()).get(MARKET_COOKIE)?.value, allowed);
  return { space, allowed, filter: marketFilter(space) as Marketplace[] | null, global: space.key === "GLOBAL" };
}

export { inMarket, productInMarket };
