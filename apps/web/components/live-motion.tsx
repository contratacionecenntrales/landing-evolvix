"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

const useIso = typeof window === "undefined" ? useEffect : useLayoutEffect;
const reduced = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** A number that counts up to its value (on arrival and on every change). The value itself is always exact. */
export function CountUp({ value, format, decimals, ms = 900 }: { value: number; format?: (n: number) => string; decimals?: number; ms?: number }) {
  const fmt = format ?? (decimals ? (n: number) => n.toFixed(decimals).replace(".", ",") : (n: number) => String(Math.round(n)));
  const [shown, setShown] = useState(value);
  const from = useRef(0);
  useIso(() => {
    if (reduced()) { setShown(value); from.current = value; return; }
    const start = from.current;
    const t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      const e = 1 - Math.pow(1 - k, 3);
      setShown(start + (value - start) * e);
      if (k < 1) raf = requestAnimationFrame(step);
      else from.current = value;
    };
    raf = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(raf); from.current = value; };
  }, [value, ms]);
  return <span className="tabular">{fmt(shown)}</span>;
}

/** The company as a living network: sources → departments → JARVIS → results, with data flowing along each link. */
export function SwarmNetwork({ counts, busy }: { counts: { ads: number; tiktok: number; factories: number; marketplaces: number; contacted: number; quoted: number }; busy: string[] }) {
  const sources = [
    { k: "tiktok", label: "TikTok Shop", sub: `${counts.tiktok} productos · 24 h`, to: 0 },
    { k: "meta", label: "Meta Ads Library", sub: `${counts.ads} anuncios · 24 h`, to: 0 },
    { k: "amazon", label: "Amazon · Walmart", sub: `${counts.marketplaces} fichas · 24 h`, to: 0 },
    { k: "alibaba", label: "Alibaba · 1688", sub: `${counts.factories} fábricas · 24 h`, to: 1 },
    { k: "aliexpress", label: "AliExpress", sub: "muestras rápidas", to: 1 },
    { k: "h10", label: "Helium 10", sub: "Xray · Cerebro · Magnet", to: 2 },
  ];
  const depts = [
    { label: "Inteligencia de mercado", keys: ["SPY", "RADAR", "ARBITRAGE", "HUNTER", "MARKET INTELLIGENCE", "SCOUT"] },
    { label: "Producto y proveedores", keys: ["SOURCING", "CFO", "COMPLIANCE", "PROVEEDORES", "COMPRAS", "SUPPLY", "IMPORT"] },
    { label: "Plataforma · Top 5", keys: ["TOP 5", "PLATFORM", "LISTING", "MEDIA BUYER", "GROWTH", "MARCAS"] },
    { label: "Director de Proyecto", keys: ["DIRECTOR", "MARKETING", "DISEÑ", "JARVIS"] },
  ];
  const outs = [
    { label: "Top 5 diario" },
    { label: `Cotizaciones · ${counts.quoted}` },
    { label: "Plan de inversión" },
    { label: `Proveedores contactados · ${counts.contacted}` },
  ];
  const W = 860, H = 340;
  const sy = (i: number) => 34 + i * ((H - 68) / (sources.length - 1));
  const dy = (i: number) => 60 + i * ((H - 120) / (depts.length - 1));
  const oy = (i: number) => 60 + i * ((H - 120) / (outs.length - 1));
  const SX = 150, DX = 360, JX = 560, JY = H / 2, OX = 700;
  const curve = (x1: number, y1: number, x2: number, y2: number) => `M${x1},${y1} C${(x1 + x2) / 2},${y1} ${(x1 + x2) / 2},${y2} ${x2},${y2}`;
  const active = (i: number) => busy.some((b) => depts[i]!.keys.some((k) => b.toUpperCase().includes(k)));
  const links: Array<{ d: string; hot: boolean }> = [
    ...sources.map((s, i) => ({ d: curve(SX, sy(i), DX - 12, dy(s.to)), hot: active(s.to) })),
    { d: curve(SX, sy(3), DX - 12, dy(3)), hot: active(3) },
    ...depts.map((_, i) => ({ d: curve(DX + 12, dy(i), JX - 30, JY), hot: active(i) })),
    ...outs.map((_, i) => ({ d: curve(JX + 30, JY, OX, oy(i)), hot: busy.length > 0 })),
  ];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Red de la empresa: fuentes, departamentos, JARVIS y resultados" data-testid="swarm-network">
      <defs>
        <radialGradient id="jcore"><stop offset="0%" stopColor="var(--accent)" stopOpacity="0.95" /><stop offset="70%" stopColor="var(--accent-strong)" stopOpacity="0.9" /><stop offset="100%" stopColor="var(--series-3)" stopOpacity="0.9" /></radialGradient>
        <filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
      </defs>
      {links.map((l, i) => (
        <g key={i}>
          <path d={l.d} fill="none" stroke={l.hot ? "var(--accent)" : "var(--border-strong)"} strokeOpacity={l.hot ? 0.7 : 1} strokeWidth={l.hot ? 1.6 : 1} className="draw" style={{ ["--len" as string]: 700, animationDelay: `${i * 40}ms` }} />
          {[0, 1].slice(0, l.hot ? 2 : 1).map((n) => (
            <circle key={n} r={l.hot ? 3 : 2.2} fill={i % 3 === 2 ? "var(--series-3)" : "var(--accent)"} filter="url(#glow)" opacity="0.95">
              <animateMotion dur={`${(l.hot ? 1.6 : 3.2) + (i % 5) * 0.3}s`} begin={`${(i % 7) * 0.37 + n * 1.1}s`} repeatCount="indefinite" path={l.d} />
            </circle>
          ))}
        </g>
      ))}
      {sources.map((s, i) => (
        <g key={s.k}>
          <circle cx={SX} cy={sy(i)} r="5" fill="var(--surface)" stroke="var(--accent)" strokeWidth="2" />
          <text x={SX - 12} y={sy(i) - 2} textAnchor="end" fontSize="12" fontWeight="600" fill="var(--text)">{s.label}</text>
          <text x={SX - 12} y={sy(i) + 12} textAnchor="end" fontSize="10" fill="var(--text-2)">{s.sub}</text>
        </g>
      ))}
      {depts.map((d, i) => (
        <g key={d.label}>
          {active(i) ? <circle cx={DX} cy={dy(i)} r="10" fill="var(--accent)" className="ring" /> : null}
          <rect x={DX - 12} y={dy(i) - 12} width="24" height="24" rx="7" fill={active(i) ? "var(--accent)" : "var(--surface)"} stroke="var(--accent-strong)" strokeWidth="1.5" />
          <text x={DX} y={dy(i) + 28} textAnchor="middle" fontSize="11" fontWeight="600" fill="var(--text)">{d.label}</text>
        </g>
      ))}
      <circle cx={JX} cy={JY} r="30" fill="var(--accent)" className="ring" />
      <circle cx={JX} cy={JY} r="30" fill="var(--accent)" className="ring" style={{ animationDelay: "1.2s" }} />
      <circle cx={JX} cy={JY} r="30" fill="url(#jcore)" filter="url(#glow)" className="breathe" />
      <text x={JX} y={JY + 4} textAnchor="middle" fontSize="12" fontWeight="800" fill="#fff" letterSpacing="1">JARVIS</text>
      <text x={JX} y={JY + 50} textAnchor="middle" fontSize="10" fill="var(--text-2)">propone · el CEO delegado decide</text>
      {outs.map((o, i) => (
        <g key={i}>
          <circle cx={OX} cy={oy(i)} r="5" fill="var(--series-3)" />
          <text x={OX + 12} y={oy(i) + 4} fontSize="12" fontWeight="600" fill="var(--text)">{o.label}</text>
        </g>
      ))}
    </svg>
  );
}

/** Continuous ticker of the latest activity (pauses on hover). */
export function Ticker({ items }: { items: Array<{ kind: string; text: string }> }) {
  if (!items.length) return null;
  const row = items.map((f, i) => (
    <span key={i} className="flex shrink-0 items-center gap-2 px-5 text-xs">
      <span className="rounded bg-accent-soft px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-accent-strong">{f.kind}</span>
      <span className="text-ink">{f.text}</span>
      <span aria-hidden className="text-line-strong">◆</span>
    </span>
  ));
  return (
    <div className="panel relative overflow-hidden rounded-xl py-2" data-testid="live-ticker" aria-label="Últimos movimientos">
      <div className="marquee">{row}{row}</div>
      <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-12 bg-gradient-to-r from-[var(--surface)] to-transparent" />
      <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 w-12 bg-gradient-to-l from-[var(--surface)] to-transparent" />
    </div>
  );
}
