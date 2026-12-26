"use client";

import { useRouter } from "next/navigation";
import { rememberMarket } from "@/lib/market-cookie";

/** Enters a market: remembers it and opens the command centre already filtered to it. */
export function OpenMarket({ market, href = "/", children, className }: { market: string; href?: string; children: React.ReactNode; className?: string }) {
  const router = useRouter();
  return (
    <button type="button" data-testid="open-market" data-market={market} className={className}
      onClick={() => { rememberMarket(market); router.push(href); router.refresh(); }}>
      {children}
    </button>
  );
}
