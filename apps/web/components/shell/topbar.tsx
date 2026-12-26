"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, Moon, Search, Sun } from "lucide-react";
import { useState } from "react";
import { trail } from "@/lib/nav";
import { LiveClock } from "@/components/live-clock";
import { openPalette } from "./command-palette";

import { THEME_COOKIE } from "@/lib/theme";
export { THEME_COOKIE };

export function setTheme(next: "light" | "dark") {
  document.documentElement.dataset.theme = next;
  document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
}

/** Where you are, the live state and the two shortcuts everyone uses. */
export function Topbar({ mode, theme }: { mode: "LIVE" | "SANDBOX"; theme: "light" | "dark" }) {
  const path = usePathname();
  const crumbs = trail(path);
  const [t, setT] = useState(theme);
  return (
    <header data-testid="topbar" className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-line bg-[var(--topbar)] px-5 backdrop-blur-md md:px-8">
      <nav aria-label="Ruta" className="flex min-w-0 items-center gap-1.5 text-[13px]" data-testid="breadcrumb">
        {crumbs.map((c, i) => (
          <span key={`${c.label}-${i}`} className="flex min-w-0 items-center gap-1.5">
            {i > 0 ? <ChevronRight aria-hidden className="size-3.5 shrink-0 text-ink-2/60" /> : null}
            {c.href && i < crumbs.length - 1 ? <Link href={c.href} className="truncate text-ink-2 hover:text-ink">{c.label}</Link>
              : <span className={`truncate ${i === crumbs.length - 1 ? "font-medium text-ink" : "text-ink-2"}`}>{c.label}</span>}
          </span>
        ))}
      </nav>
      <div className="ml-auto flex items-center gap-2">
        <span className="hidden items-center gap-2 rounded-md border border-line bg-surface px-2 py-1 text-[12px] text-ink-2 lg:flex" data-testid="status">
          <span className="live-dot" aria-hidden />Operativo<span className="text-ink-2/50">·</span><span className="font-mono text-[11px]">{mode}</span>
        </span>
        <span className="hidden font-mono text-[12px] text-ink-2 xl:inline"><LiveClock compact /></span>
        <button type="button" onClick={openPalette} className="grid size-8 place-items-center rounded-md border border-line bg-surface text-ink-2 hover:text-ink md:hidden" title="Buscar (⌘K)">
          <Search aria-hidden className="size-4" />
        </button>
        <button type="button" data-testid="theme-toggle" title={t === "dark" ? "Tema claro" : "Tema oscuro"}
          onClick={() => { const n = t === "dark" ? "light" : "dark"; setTheme(n); setT(n); }}
          className="grid size-8 place-items-center rounded-md border border-line bg-surface text-ink-2 transition-colors hover:text-ink">
          {t === "dark" ? <Sun aria-hidden className="size-4" /> : <Moon aria-hidden className="size-4" />}<span className="sr-only">Cambiar tema</span>
        </button>
      </div>
    </header>
  );
}
