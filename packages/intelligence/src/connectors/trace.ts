import type { Transport } from "@evolvix/marketplaces";
import type { CallTrace } from "../types.js";

/** Records every exchange (method, host, path, status, ms) for the scout's report and its live terminal. */
export function traced(transport: Transport, sink: (c: CallTrace) => void, now: () => number = () => performance.now()): Transport {
  return async (req) => {
    const t0 = now();
    const url = new URL(req.url);
    try {
      const res = await transport(req);
      sink({ method: req.method, host: url.host, path: url.pathname, status: res.status, ms: Math.round(now() - t0) });
      return res;
    } catch (e) {
      sink({ method: req.method, host: url.host, path: url.pathname, status: 0, ms: Math.round(now() - t0) });
      throw e;
    }
  };
}

// ─── Tolerant field access for scraper outputs (actors differ in naming) ─────
type Obj = Record<string, unknown>;

/** First present value among aliases; dotted paths reach into nested objects («price.amount»). */
export function pick(o: Obj, aliases: string[]): unknown {
  for (const a of aliases) {
    let v: unknown = o;
    for (const k of a.split(".")) v = v && typeof v === "object" ? (v as Obj)[k] : undefined;
    if (v !== undefined && v !== null && v !== "") return v;
  }
  return undefined;
}

/** «$19.99», «1.2K», «20%», «4,6» → number (percent strings → fraction). */
export function num(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  let s = v.trim().replace(/[$€£¥\s]/g, "").replace(/(US|USD|EUR|GBP|CNY)/gi, "");
  const pct = s.endsWith("%");
  if (pct) s = s.slice(0, -1);
  let mult = 1;
  const suffix = s.slice(-1).toUpperCase();
  if (suffix === "K" || suffix === "M") { mult = suffix === "K" ? 1e3 : 1e6; s = s.slice(0, -1); }
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d+,\d+$/.test(s)) s = s.replace(",", ".");
  else s = s.replace(/,/g, "");
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return pct ? (n * mult) / 100 : n * mult;
}

/** A rate that may come as 0.2, 20 or «20%» → fraction. */
export function rate(v: unknown): number | null {
  const n = num(v);
  if (n === null) return null;
  return typeof v === "string" && v.trim().endsWith("%") ? n : n > 1 ? n / 100 : n;
}

export function str(v: unknown): string {
  return v === undefined || v === null ? "" : String(v);
}

export function bool(v: unknown): boolean {
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v !== 0;
  return /^(true|yes|y|1|sí|si)$/i.test(str(v).trim());
}

/** Unix seconds / ms or ISO → ISO date-time. */
export function isoDate(v: unknown): string | null {
  if (v === undefined || v === null || v === "") return null;
  if (typeof v === "number") return new Date(v < 1e12 ? v * 1000 : v).toISOString();
  const s = String(v);
  if (/^\d+$/.test(s)) return isoDate(Number(s));
  const t = Date.parse(s);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}
