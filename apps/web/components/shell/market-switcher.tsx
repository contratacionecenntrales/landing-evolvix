"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, ChevronsUpDown, Globe2, Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { rememberMarket } from "@/lib/market-cookie";

export interface SwitcherMarket { key: string; name: string; code: string; currency: string; stripes: readonly string[]; marketplaces: number; focus?: boolean }

/** Flag-like badge from the national colours (vertical stripes; the global view shows a globe). */
export function MarketBadge({ m, size = 28 }: { m: Pick<SwitcherMarket, "key" | "code" | "stripes">; size?: number }) {
  if (m.key === "GLOBAL") {
    return <span aria-hidden className="grid shrink-0 place-items-center rounded-md bg-[var(--text)] text-[var(--surface)]" style={{ width: size, height: size }}><Globe2 className="size-4" /></span>;
  }
  return (
    <span aria-hidden className="relative flex shrink-0 overflow-hidden rounded-md shadow-[inset_0_0_0_1px_rgba(16,24,40,0.12)]" style={{ width: size, height: size }}>
      {m.stripes.map((c, i) => <span key={i} className="h-full flex-1" style={{ background: c }} />)}
      <span className="absolute inset-x-0 bottom-0 bg-black/55 text-center font-mono text-[8.5px] leading-[11px] font-semibold text-white">{m.code}</span>
    </span>
  );
}

/** Switch the market in one click, like switching sub-accounts: every scoped room shows that country only. */
export function MarketSwitcher({ current, markets }: { current: SwitcherMarket; markets: SwitcherMarket[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);
  const pick = (key: string) => { rememberMarket(key); setOpen(false); setQ(""); router.refresh(); };
  const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const shown = markets.filter((m) => !q || fold(`${m.name} ${m.code}`).includes(fold(q)));
  const single = markets.length === 1;
  return (
    <div ref={box} className="relative px-3 pt-3">
      <button type="button" data-testid="market-switcher" data-market={current.key} disabled={single} onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox" aria-expanded={open}
        className="flex w-full items-center gap-2.5 rounded-lg border border-line bg-surface px-2 py-1.5 text-left transition-colors hover:border-line-strong disabled:cursor-default">
        <MarketBadge m={current} />
        <span className="min-w-0 leading-tight">
          <span className="block truncate text-[13px] font-medium">{current.name}</span>
          <span className="block text-[11px] text-ink-2">{current.key === "GLOBAL" ? `${markets.length - 1} mercados` : `${current.marketplaces} marketplaces · ${current.currency}`}</span>
        </span>
        {single ? null : <ChevronsUpDown aria-hidden className="ml-auto size-3.5 shrink-0 text-ink-2" />}
      </button>
      {open ? (
        <div role="listbox" aria-label="Mercados" data-testid="market-menu"
          className="absolute inset-x-3 top-[calc(100%+4px)] z-40 overflow-hidden rounded-lg border border-line bg-surface shadow-[0_16px_40px_-12px_rgba(10,14,20,0.3)]">
          <div className="flex items-center gap-2 border-b border-line px-2.5">
            <Search aria-hidden className="size-3.5 text-ink-2" />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar mercado…" style={{ outline: "none" }}
              onKeyDown={(e) => { if (e.key === "Enter" && shown[0]) pick(shown[0].key); }}
              className="h-9 flex-1 bg-transparent text-[12.5px] placeholder:text-ink-2/70" data-testid="market-search" />
          </div>
          <div className="max-h-[50vh] overflow-y-auto p-1">
            {shown.map((m, i) => (
              <div key={m.key}>
              {m.focus && !shown.slice(0, i).some((x) => x.focus) ? <p className="px-2 pt-1.5 pb-0.5 text-[10.5px] font-medium tracking-wide text-ink-2 uppercase">Foco</p> : null}
              {!m.focus && m.key !== "GLOBAL" && shown.slice(0, i).some((x) => x.focus) && !shown.slice(0, i).some((x) => !x.focus && x.key !== "GLOBAL")
                ? <p className="mt-1 border-t border-line px-2 pt-2 pb-0.5 text-[10.5px] font-medium tracking-wide text-ink-2 uppercase">Otros mercados</p> : null}
              <button key={m.key} type="button" role="option" aria-selected={m.key === current.key} data-testid="market-option" data-market={m.key} onClick={() => pick(m.key)}
                className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left hover:bg-[var(--hover)]">
                <MarketBadge m={m} size={24} />
                <span className="min-w-0 flex-1 truncate text-[12.5px]">{m.name}</span>
                {m.key === current.key ? <Check aria-hidden className="size-3.5 text-accent-strong" /> : <span className="font-mono text-[10.5px] text-ink-2">{m.currency}</span>}
              </button>
              </div>
            ))}
            {shown.length === 0 ? <p className="px-2 py-3 text-center text-[12px] text-ink-2">Ningún mercado coincide.</p> : null}
          </div>
          <Link href="/mercados" onClick={() => setOpen(false)} className="block border-t border-line px-3 py-2 text-[12px] text-ink-2 hover:bg-[var(--hover)] hover:text-ink">Ver todos los mercados →</Link>
        </div>
      ) : null}
    </div>
  );
}
