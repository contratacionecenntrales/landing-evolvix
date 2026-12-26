import type { CatalogMarketplace, CatalogVerdict } from "@evolvix/intelligence";

export const SHORT: Record<CatalogMarketplace, string> = {
  AMAZON_US: "AMZ US", AMAZON_UK: "AMZ UK", AMAZON_DE: "AMZ DE", AMAZON_FR: "AMZ FR", AMAZON_IT: "AMZ IT", AMAZON_ES: "AMZ ES",
  WALMART_US: "Walmart", EBAY_US: "eBay", ETSY_US: "Etsy", TIKTOK_US: "TikTok", TEMU_US: "Temu", ALIEXPRESS_US: "AliExpress",
};

export const VERDICT: Record<CatalogVerdict, { label: string; dot: string }> = {
  CANDIDATO: { label: "Candidato", dot: "bg-good" },
  VIGILAR: { label: "Vigilar", dot: "bg-warning" },
  DESCARTAR: { label: "Descartar", dot: "bg-line-strong" },
};

export function VerdictBadge({ verdict }: { verdict: CatalogVerdict }) {
  const v = VERDICT[verdict];
  return (
    <span className="inline-flex h-5 items-center gap-1.5 rounded-md border border-line-strong bg-surface px-1.5 text-[11.5px] font-medium whitespace-nowrap text-ink" data-verdict={verdict}>
      <span aria-hidden className={`size-1.5 rounded-full ${v.dot}`} />{v.label}
    </span>
  );
}

/** A 0-1 value as a thin bar with its number (one series; the number in ink). */
export function Meter({ value, label }: { value: number | null; label?: string }) {
  if (value === null) return <span className="text-[12px] text-ink-2">—</span>;
  return (
    <span className="inline-flex items-center gap-2" title={label}>
      <span className="relative h-1.5 w-16 overflow-hidden rounded-full bg-series-1-track" aria-hidden>
        <span className="absolute inset-y-0 left-0 rounded-full bg-series-1" style={{ width: `${Math.max(2, Math.round(value * 100))}%` }} />
      </span>
      <span className="w-7 text-right font-mono text-[12px] tabular-nums text-ink">{Math.round(value * 100)}</span>
    </span>
  );
}

export const pct = (x: number | null) => (x === null ? "—" : `${(x * 100).toFixed(1).replace(".", ",")} %`);
export const money = (x: number | null, cur = "USD") => (x === null ? "—" : `${x.toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${cur === "USD" ? "$" : cur === "EUR" ? "€" : cur === "GBP" ? "£" : cur}`);
export const when = (d: Date) => d.toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Madrid" });
