import Link from "next/link";
import type { MarketContext } from "@/lib/market";
import { MarketBadge } from "@/components/shell/market-switcher";

/** Small chip for rooms that show only the market chosen in the switcher. */
export function MarketScope({ market, hidden }: { market: MarketContext; hidden?: number }) {
  if (market.global) return null;
  return (
    <Link href="/mercados" data-testid="market-scope" data-market={market.space.key}
      className="inline-flex w-fit items-center gap-2 rounded-md border border-line bg-surface px-2 py-1 text-[12.5px] text-ink-2 hover:border-line-strong">
      <MarketBadge m={market.space} size={16} />
      <span>Mercado: <span className="font-medium text-ink">{market.space.name}</span></span>
      {hidden ? <span className="font-mono text-[11px]">· {hidden} de otros mercados ocultos</span> : null}
    </Link>
  );
}
