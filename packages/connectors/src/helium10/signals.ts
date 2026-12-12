import type { Competitor, KeywordSignal, MarketSignals } from "@evolvix/gatekeeper";
import type { ParsedRow } from "./parse.js";

/**
 * Turn normalised Helium 10 rows into Gatekeeper `MarketSignals` fields.
 *
 * What Helium 10 exports can and cannot provide is explicit: anything not derivable
 * (BSR 90/365 history, 12-month sales, PPC conversion rate) is listed in `missing` so the
 * UI asks the user for it instead of inventing it.
 */
export interface SignalsInput {
  xray?: ParsedRow[];
  cerebro?: ParsedRow[];
  magnet?: ParsedRow[];
  /** Brands Evolvix considers established/registered in this niche (manual list). */
  establishedBrands?: readonly string[];
  /** How many first-page competitors define the "top" (default 10). */
  topN?: number;
}

export type SignalField = keyof MarketSignals;

export interface SignalsBuild {
  signals: Partial<MarketSignals>;
  /** Which source produced each field. */
  provenance: Partial<Record<SignalField, string>>;
  missing: SignalField[];
  notes: string[];
}

const AMAZON_SELLER_RE = /^amazon(\.com|\.co\.uk|\.de|\.fr|\.it|\.es)?$/i;

export function buildSignals(input: SignalsInput): SignalsBuild {
  const topN = input.topN ?? 10;
  const signals: Partial<MarketSignals> = {};
  const provenance: SignalsBuild["provenance"] = {};
  const notes: string[] = [];
  const brands = new Set((input.establishedBrands ?? []).map((b) => b.trim().toLowerCase()));

  if (input.xray && input.xray.length > 0) {
    const organic = input.xray.filter((r) => r.data.sponsored !== true);
    const top = [...organic]
      .sort((a, b) => num(b.data.monthlyRevenue) - num(a.data.monthlyRevenue))
      .slice(0, topN);
    signals.competitors = top.map((r): Competitor => ({
      asin: String(r.data.asin),
      price: num(r.data.price),
      reviews: num(r.data.reviews),
      rating: num(r.data.rating),
      monthlyRevenue: num(r.data.monthlyRevenue),
      isAmazonRetail: isAmazonRetail(r),
      isEstablishedBrand: typeof r.data.brand === "string" && brands.has(r.data.brand.toLowerCase()),
    }));
    // "Typical top-10 seller": mean monthly units of the top-N by revenue.
    signals.monthlyUnits = Math.round(top.reduce((s, r) => s + num(r.data.monthlySales), 0) / top.length);
    provenance.competitors = "Xray";
    provenance.monthlyUnits = `Xray (media top ${top.length})`;
    if (brands.size === 0) notes.push("Sin lista de marcas establecidas: isEstablishedBrand = false en todos los competidores.");
    if (organic.length < input.xray.length) notes.push(`${input.xray.length - organic.length} resultados patrocinados excluidos.`);
  }

  const keywords = mergeKeywords(input.cerebro ?? [], input.magnet ?? []);
  if (keywords.length > 0) {
    signals.keywords = keywords;
    provenance.keywords = [input.cerebro?.length ? "Cerebro" : null, input.magnet?.length ? "Magnet" : null].filter(Boolean).join(" + ");
    const noBid = keywords.filter((k) => k.cpc === 0).length;
    if (noBid > 0) notes.push(`${noBid} keyword(s) sin puja sugerida (CPC = 0).`);
  }

  const required: SignalField[] = [
    "monthlyUnits", "bsr90dAvg", "bsr365dAvg", "monthlySales12m", "competitors", "keywords", "ppcConversionRate",
  ];
  const missing = required.filter((k) => signals[k] === undefined);
  return { signals, provenance, missing, notes };
}

/** Merge Cerebro + Magnet by keyword: max search volume; Cerebro bid preferred over Magnet. */
export function mergeKeywords(cerebro: ParsedRow[], magnet: ParsedRow[]): KeywordSignal[] {
  const out = new Map<string, KeywordSignal>();
  const add = (r: ParsedRow, priority: boolean) => {
    const keyword = String(r.data.keyword).trim();
    const key = keyword.toLowerCase();
    const volume = num(r.data.searchVolume);
    const cpc = num(r.data.suggestedBid);
    const prev = out.get(key);
    if (!prev) { out.set(key, { keyword, searchVolume: volume, cpc }); return; }
    prev.searchVolume = Math.max(prev.searchVolume, volume);
    if ((priority && cpc > 0) || prev.cpc === 0) prev.cpc = cpc || prev.cpc;
  };
  cerebro.forEach((r) => add(r, true));
  magnet.forEach((r) => add(r, false));
  return [...out.values()].sort((a, b) => b.searchVolume - a.searchVolume);
}

function isAmazonRetail(r: ParsedRow): boolean {
  const seller = typeof r.data.seller === "string" ? r.data.seller.trim() : "";
  const fulfillment = typeof r.data.fulfillment === "string" ? r.data.fulfillment.trim().toUpperCase() : "";
  return AMAZON_SELLER_RE.test(seller) || fulfillment === "AMZ" || fulfillment === "AMAZON";
}

const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
