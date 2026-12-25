"use client";

import { useRouter } from "next/navigation";
import { CornerDownLeft, Globe2, Moon, Search, Sun } from "lucide-react";
import { rememberMarket } from "@/lib/market-cookie";
import { useEffect, useMemo, useRef, useState } from "react";
import { NAV, type NavIcon } from "@/lib/nav";

const EVENT = "evx:palette";
export function openPalette() { window.dispatchEvent(new Event(EVENT)); }

interface Entry { id: string; group: string; label: string; hint: string; Icon: NavIcon; run: () => void }

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** ⌘K / Ctrl+K: jump to any room or run a command from the keyboard. */
export function CommandPalette({ role, areas = [], markets = [], current }: { role: string; areas?: string[]; markets?: { key: string; name: string }[]; current?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen((o) => !o); }
      else if (e.key === "/" && !open && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement)) { e.preventDefault(); setOpen(true); }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener(EVENT, onOpen);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener(EVENT, onOpen); };
  }, [open]);
  useEffect(() => { if (open) { setQ(""); setSel(0); requestAnimationFrame(() => input.current?.focus()); } }, [open]);

  const entries = useMemo<Entry[]>(() => {
    const go = (href: string) => () => { setOpen(false); router.push(href); };
    const out: Entry[] = [];
    for (const g of NAV) {
      for (const it of g.items) {
        if (it.ownerOnly && role !== "OWNER") continue;
        if (areas.length && !areas.includes(g.label)) continue;
        out.push({ id: it.href, group: g.label, label: it.label, hint: it.hint, Icon: it.Icon, run: go(it.href) });
        for (const c of it.children ?? []) out.push({ id: c.href, group: g.label, label: `${it.label} › ${c.label}`, hint: c.hint, Icon: c.Icon, run: go(c.href) });
      }
    }
    const theme = (t: "light" | "dark") => () => {
      document.documentElement.dataset.theme = t;
      document.cookie = `evx-theme=${t}; path=/; max-age=31536000; samesite=lax`;
      setOpen(false);
    };
    if (markets.length > 1) {
      for (const m of markets) {
        out.push({ id: `market-${m.key}`, group: "Mercados", label: `Mercado: ${m.name}`, hint: m.key === current ? "Mercado actual" : "Cambiar de mercado", Icon: Globe2,
          run: () => { rememberMarket(m.key); setOpen(false); router.refresh(); } });
      }
    }
    out.push({ id: "theme-light", group: "Comandos", label: "Tema claro", hint: "Interfaz clara (por defecto)", Icon: Sun, run: theme("light") });
    out.push({ id: "theme-dark", group: "Comandos", label: "Tema oscuro", hint: "War Room en oscuro", Icon: Moon, run: theme("dark") });
    return out;
  }, [role, areas, router, markets, current]);

  const shown = useMemo(() => {
    const terms = fold(q).split(/\s+/).filter(Boolean);
    if (!terms.length) return entries;
    return entries.filter((e) => { const hay = fold(`${e.label} ${e.hint} ${e.group}`); return terms.every((t) => hay.includes(t)); });
  }, [q, entries]);
  useEffect(() => { setSel(0); }, [q]);
  useEffect(() => { list.current?.querySelector<HTMLElement>(`[data-index="${sel}"]`)?.scrollIntoView({ block: "nearest" }); }, [sel]);

  if (!open) return null;
  let lastGroup = "";
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-[rgba(10,14,20,0.32)] px-4 pt-[14vh] backdrop-blur-[2px]" onMouseDown={() => setOpen(false)} data-testid="palette">
      <div role="dialog" aria-modal="true" aria-label="Buscar o ir a" onMouseDown={(e) => e.stopPropagation()}
        className="w-full max-w-[560px] overflow-hidden rounded-xl border border-line bg-surface shadow-[0_24px_64px_-16px_rgba(10,14,20,0.35)]">
        <div className="flex items-center gap-2.5 border-b border-line px-4">
          <Search aria-hidden className="size-4 text-ink-2" />
          <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Busca una sala o un comando…" data-testid="palette-input" style={{ outline: "none" }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(s + 1, shown.length - 1)); }
              else if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
              else if (e.key === "Enter") { e.preventDefault(); shown[sel]?.run(); }
              else if (e.key === "Escape") setOpen(false);
            }}
            className="h-12 flex-1 bg-transparent text-[14px] outline-none placeholder:text-ink-2/70" />
          <kbd className="rounded border border-line px-1.5 font-mono text-[10.5px] text-ink-2">esc</kbd>
        </div>
        <div ref={list} className="max-h-[52vh] overflow-y-auto p-1.5">
          {shown.length === 0 ? <p className="px-3 py-6 text-center text-[13px] text-ink-2">Nada coincide con «{q}».</p> : null}
          {shown.map((e, i) => {
            const head = e.group !== lastGroup ? (lastGroup = e.group) : null;
            return (
              <div key={e.id}>
                {head ? <div className="px-2.5 pt-2.5 pb-1 text-[11px] font-medium text-ink-2/80">{head}</div> : null}
                <button type="button" data-index={i} data-testid="palette-item" onMouseMove={() => setSel(i)} onClick={e.run}
                  className={`flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-left ${i === sel ? "bg-[var(--hover)]" : ""}`}>
                  <e.Icon aria-hidden className="size-4 shrink-0 text-ink-2" strokeWidth={1.75} />
                  <span className="text-[13.5px] text-ink">{e.label}</span>
                  <span className="truncate text-[12.5px] text-ink-2">{e.hint}</span>
                  {i === sel ? <CornerDownLeft aria-hidden className="ml-auto size-3.5 shrink-0 text-ink-2" /> : null}
                </button>
              </div>
            );
          })}
        </div>
        <div className="flex items-center gap-4 border-t border-line px-4 py-2 text-[11.5px] text-ink-2">
          <span><kbd className="font-mono">↑↓</kbd> moverse</span><span><kbd className="font-mono">↵</kbd> abrir</span><span className="ml-auto"><kbd className="font-mono">⌘K</kbd> o <kbd className="font-mono">/</kbd> en cualquier sala</span>
        </div>
      </div>
    </div>
  );
}
