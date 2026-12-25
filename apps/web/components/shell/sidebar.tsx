"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut, Search } from "lucide-react";
import { NAV, isActive, type NavBadgeKey } from "@/lib/nav";
import { openPalette } from "./command-palette";
import { MarketSwitcher, type SwitcherMarket } from "./market-switcher";

export interface SidebarBadge { count: number; tone: "critical" | "warning" | "neutral"; title: string; testId: string }

/** The company map: compact rows, one accent for where you are, counters only where something waits for you. */
export function Sidebar({ mode, who, areas, badges, canLogout, market, markets }: {
  mode: "LIVE" | "SANDBOX";
  market: SwitcherMarket;
  markets: SwitcherMarket[];
  who: { name: string; role: string; roleName: string };
  /** Permisos por área: the menu groups this user may open (empty = all). */
  areas?: string[];
  badges: Partial<Record<NavBadgeKey, SidebarBadge>>;
  canLogout: boolean;
}) {
  const path = usePathname();
  return (
    <aside className="sticky top-0 hidden h-screen w-[248px] shrink-0 flex-col border-r border-line bg-[var(--sidebar)] md:flex" data-testid="sidebar">
      <div className="flex h-14 items-center gap-2.5 border-b border-line px-4">
        <svg aria-hidden viewBox="0 0 32 32" className="size-7 shrink-0" data-testid="brand-mark">
          <rect width="32" height="32" rx="7" fill="var(--text)" />
          <path d="M10 9.5h12M10 16h8.5M10 22.5h12M10 9.5v13" stroke="var(--surface)" strokeWidth="2.6" strokeLinecap="round" />
          <circle cx="23" cy="16" r="2" fill="var(--accent)" />
        </svg>
        <div className="min-w-0 leading-tight">
          <div className="text-[13.5px] font-semibold tracking-tight">Evolvix</div>
          <div className="text-[11px] text-ink-2">Commerce OS</div>
        </div>
        <span className={`ml-auto rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-medium tracking-wide ${mode === "LIVE" ? "border-good/40 text-good-text" : "border-warning/40 text-warning"}`} data-testid="mode-chip">{mode}</span>
      </div>
      <MarketSwitcher current={market} markets={markets} />
      <div className="px-3 pt-2">
        <button type="button" onClick={openPalette} data-testid="palette-trigger"
          className="flex h-8 w-full items-center gap-2 rounded-md border border-line bg-surface px-2.5 text-[12.5px] text-ink-2 transition-colors hover:border-line-strong hover:text-ink">
          <Search aria-hidden className="size-3.5" />Buscar o ir a…<kbd className="ml-auto font-mono text-[10.5px] text-ink-2">⌘K</kbd>
        </button>
      </div>
      <nav className="flex-1 overflow-y-auto px-3 pt-2 pb-4" aria-label="Salas">
        {NAV.map((g) => {
          const items = areas?.length && !areas.includes(g.label) ? [] : g.items.filter((it) => !it.ownerOnly || who.role === "OWNER");
          if (!items.length) return null;
          return (
            <div key={g.label} className="mt-3 first:mt-1">
              <div className="mb-1 px-2 text-[11px] font-medium text-ink-2/80">{g.label}</div>
              {items.map((it) => {
                const active = isActive(it.href, path);
                const exact = active && !it.children?.some((c) => isActive(c.href, path));
                const b = it.badge ? badges[it.badge] : undefined;
                return (
                  <div key={it.href}>
                    <Link href={it.href} title={it.hint} aria-current={exact ? "page" : undefined}
                      className={`group flex h-8 items-center gap-2.5 rounded-md px-2 text-[13px] transition-colors ${exact
                        ? "bg-surface font-medium text-ink shadow-[0_0_0_1px_var(--border),0_1px_2px_rgba(16,24,40,0.05)]"
                        : active ? "font-medium text-ink" : "text-ink-2 hover:bg-[var(--hover)] hover:text-ink"}`}>
                      <it.Icon aria-hidden className={`size-4 shrink-0 ${active ? "text-accent-strong" : "text-ink-2/80 group-hover:text-ink-2"}`} strokeWidth={1.75} />
                      <span className="truncate">{it.label}</span>
                      {b && b.count > 0 ? (
                        <span data-testid={b.testId} title={b.title}
                          className={`ml-auto min-w-5 rounded px-1 text-center font-mono text-[11px] leading-5 font-medium ${b.tone === "critical" ? "bg-critical/10 text-critical" : b.tone === "warning" ? "bg-warning/12 text-warning" : "bg-surface-3 text-ink-2"}`}>
                          {b.count}
                        </span>
                      ) : null}
                    </Link>
                    {it.children && active ? (
                      <div className="relative mt-0.5 mb-1 ml-[17px] border-l border-line pl-2.5">
                        {it.children.map((c) => {
                          const on = isActive(c.href, path);
                          return (
                            <Link key={c.href} href={c.href} title={c.hint} aria-current={on ? "page" : undefined}
                              className={`flex h-7 items-center rounded-md px-2 text-[12.5px] ${on ? "bg-surface font-medium text-ink shadow-[0_0_0_1px_var(--border)]" : "text-ink-2 hover:bg-[var(--hover)] hover:text-ink"}`}>
                              {c.label}
                            </Link>
                          );
                        })}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          );
        })}
      </nav>
      <div className="flex items-center gap-2.5 border-t border-line px-3 py-3">
        <div aria-hidden className="grid size-7 place-items-center rounded-full bg-[var(--text)] text-[11px] font-semibold text-[var(--surface)]">{who.name.slice(0, 1).toUpperCase()}</div>
        <div className="min-w-0 text-xs leading-tight" data-testid="who" data-role={who.role}>
          <div className="truncate font-medium">{who.name}</div><div className="text-ink-2">{who.roleName}</div>
        </div>
        {canLogout ? (
          <form action="/salir" method="post" className="ml-auto">
            <button type="submit" data-testid="logout" title="Salir" className="grid size-7 place-items-center rounded-md text-ink-2 hover:bg-[var(--hover)] hover:text-ink">
              <LogOut aria-hidden className="size-3.5" /><span className="sr-only">Salir</span>
            </button>
          </form>
        ) : null}
      </div>
    </aside>
  );
}
