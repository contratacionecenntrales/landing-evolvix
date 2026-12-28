/**
 * Catalog scanner (`evolvix-catalog-2026.12`): sweeps the marketplaces by keyword, resolves the same product across
 * them and analyses every product one by one — demand, price per marketplace, supply floor, screening margin,
 * competition, arbitrage, breadth, differentiation, flags, score, verdict and next step.
 *
 * `scanMarketplaces` is the I/O edge (it only calls `IntelSources`); `analyzeCatalog` is pure and deterministic:
 * the same listings give the same products, scores and hash. Every margin is an ESTIMATE for ranking only: the
 * decision needs the 12-point validation with the full Gatekeeper calculation (and the Xray of the niche).
 */
import { piecewise, sha256, type Curve } from "@evolvix/gatekeeper";
import { idf, similarity, tokens } from "./analysis/text.js";
import type { IntelSources } from "./connectors/sources.js";
import { SourceNotConfiguredError } from "./connectors/sources.js";
import { INTEL_POLICY, type IntelPolicy } from "./policy.js";
import type { PresenceListing, PresenceMarketplace } from "./types.js";

export type CatalogMarketplace = PresenceMarketplace;

export const CATALOG_MARKETPLACES: CatalogMarketplace[] = [
  "AMAZON_US", "WALMART_US", "EBAY_US", "ETSY_US", "TIKTOK_US", "TEMU_US", "ALIEXPRESS_US",
  "AMAZON_UK", "AMAZON_DE", "AMAZON_FR", "AMAZON_IT", "AMAZON_ES",
];

export const CATALOG_LABEL: Record<CatalogMarketplace, string> = {
  AMAZON_US: "Amazon US", AMAZON_UK: "Amazon UK", AMAZON_DE: "Amazon DE", AMAZON_FR: "Amazon FR", AMAZON_IT: "Amazon IT", AMAZON_ES: "Amazon ES",
  WALMART_US: "Walmart US", EBAY_US: "eBay US", ETSY_US: "Etsy", TIKTOK_US: "TikTok Shop US", TEMU_US: "Temu", ALIEXPRESS_US: "AliExpress",
};

export interface CatalogPolicy {
  version: string;
  /** Listings per sweep (keyword × marketplace) asked to eBay and Etsy; Amazon and the scrapers use their own pages. */
  pageSize: number;
  /** Amazon US results enriched with Buy Box + SP-API fees (search order by BSR). */
  amazonUsWithOffers: number;
  /** Cap of listings analysed in one scan (the clustering compares listings that share a word). */
  maxListings: number;
  matchSimilarity: number;
  /** Anchor priority: the first listing of a product (by this order) names it and the others are compared to it. */
  anchorOrder: CatalogMarketplace[];
  /** Marketplaces that tell the retail price a US shopper pays (median, first one present wins). */
  ceilingOrder: CatalogMarketplace[];
  /** Retail prices in China (and eBay listings shipped from CN): an upper bound of the factory cost. */
  floorMarketplaces: CatalogMarketplace[];
  curves: {
    bsr: Curve; dailySales: Curve; chinaDailySales: Curve; walmartReviews: Curve; etsyFavorites: Curve;
    offers: Curve; sellers: Curve; arbitrage: Curve; breadth: Curve; margin: Curve;
  };
  demandWeights: { bsr: number; tiktok: number; walmart: number; etsy: number; china: number };
  weights: { demand: number; margin: number; competition: number; arbitrage: number; breadth: number };
  /** A margin computed without a fulfilment fee is optimistic: its sub-score is capped. */
  noFulfilmentMarginCap: number;
  amazonRetailFactor: number;
  verdict: { candidate: number; discard: number; minMargin: number; killMargin: number };
  flags: { priceWarRatio: number; lowPriceUsd: number; lowRating: number };
}

export const CATALOG_POLICY: CatalogPolicy = {
  version: "evolvix-catalog-2026.12",
  pageSize: 50,
  amazonUsWithOffers: 10,
  maxListings: 3000,
  matchSimilarity: 0.4,
  anchorOrder: ["AMAZON_US", "WALMART_US", "TIKTOK_US", "AMAZON_UK", "AMAZON_DE", "AMAZON_FR", "AMAZON_IT", "AMAZON_ES", "EBAY_US", "TEMU_US", "ALIEXPRESS_US", "ETSY_US"],
  ceilingOrder: ["AMAZON_US", "WALMART_US", "TIKTOK_US", "EBAY_US"],
  floorMarketplaces: ["TEMU_US", "ALIEXPRESS_US", "EBAY_US"],
  curves: {
    bsr: [[100, 1], [1_000, 0.9], [5_000, 0.7], [20_000, 0.45], [60_000, 0.15], [150_000, 0]],
    dailySales: [[0, 0], [20, 0.3], [100, 0.7], [400, 1]],
    chinaDailySales: [[0, 0], [10, 0.2], [40, 0.6], [150, 1]],
    walmartReviews: [[0, 0], [100, 0.35], [500, 0.75], [2_000, 1]],
    etsyFavorites: [[0, 0], [300, 0.3], [1_500, 0.7], [5_000, 1]],
    offers: [[1, 1], [5, 0.8], [15, 0.45], [30, 0.1]],
    sellers: [[1, 1], [3, 0.8], [6, 0.5], [12, 0.15]],
    arbitrage: [[1.5, 0], [2.5, 0.5], [4, 0.9], [6, 1]],
    breadth: [[1, 0.15], [3, 0.55], [5, 0.85], [7, 1]],
    margin: [[0.05, 0], [0.15, 0.3], [0.25, 0.6], [0.4, 0.9], [0.5, 1]],
  },
  demandWeights: { bsr: 0.4, tiktok: 0.25, walmart: 0.15, etsy: 0.1, china: 0.1 },
  weights: { demand: 0.3, margin: 0.25, competition: 0.2, arbitrage: 0.15, breadth: 0.1 },
  noFulfilmentMarginCap: 0.6,
  amazonRetailFactor: 0.5,
  verdict: { candidate: 60, discard: 40, minMargin: 0.25, killMargin: 0.12 },
  flags: { priceWarRatio: 0.7, lowPriceUsd: 10, lowRating: 4.2 },
};

// ─── Scan (I/O edge) ─────────────────────────────────────────────────────────

export interface CatalogListing extends PresenceListing { keyword: string }

export interface CatalogSweep {
  keyword: string;
  marketplace: CatalogMarketplace;
  status: "OK" | "FAILED" | "NOT_CONFIGURED";
  listings: number;
  /** Matches the marketplace reports for the keyword (Amazon, eBay, Etsy); what was read is `listings`. */
  total?: number;
  error?: string;
}

export interface CatalogScanResult { listings: CatalogListing[]; sweeps: CatalogSweep[] }

const AMAZON_EU = ["AMAZON_UK", "AMAZON_DE", "AMAZON_FR", "AMAZON_IT", "AMAZON_ES"] as const;
const asinOf = (l: PresenceListing) => (l.marketplace.startsWith("AMAZON_") ? l.id.slice(l.marketplace.length + 1) : null);

/**
 * Sweeps every keyword in every marketplace. A source that fails or is not configured is recorded and the scan goes on.
 * Amazon EU: the search gives title and BSR; a product also found in Amazon US is priced there with its Buy Box and fees.
 */
export async function scanMarketplaces(
  sources: IntelSources, keywords: string[], marketplaces: CatalogMarketplace[],
  onProgress?: (s: CatalogSweep, done: number, total: number) => void, policy: CatalogPolicy = CATALOG_POLICY,
): Promise<CatalogScanResult> {
  const order = CATALOG_MARKETPLACES.filter((m) => marketplaces.includes(m)); // US first: EU pricing uses the US ASINs
  const listings: CatalogListing[] = [];
  const sweeps: CatalogSweep[] = [];
  const total = keywords.length * order.length;
  for (const keyword of keywords) {
    const usAsins = new Set<string>();
    for (const mp of order) {
      const sweep: CatalogSweep = { keyword, marketplace: mp, status: "OK", listings: 0 };
      try {
        let found: PresenceListing[];
        if (mp === "AMAZON_US") {
          const r = await sources.amazonSearch(keyword, mp, policy.amazonUsWithOffers);
          found = r.listings; sweep.total = r.total;
          for (const l of found) usAsins.add(asinOf(l)!);
        } else if ((AMAZON_EU as readonly string[]).includes(mp)) {
          const eu = mp as (typeof AMAZON_EU)[number];
          const r = await sources.amazonSearch(keyword, eu, 0);
          sweep.total = r.total;
          found = [];
          for (const l of r.listings) {
            const asin = asinOf(l)!;
            found.push(usAsins.has(asin) ? (await sources.amazonAsin(asin, eu, true)) ?? l : l);
          }
        } else if (mp === "WALMART_US") found = await sources.walmartSearch(keyword);
        else if (mp === "EBAY_US") { const r = await sources.ebaySearch(keyword, policy.pageSize); found = r.listings; sweep.total = r.total; }
        else if (mp === "ETSY_US") { const r = await sources.etsySearch(keyword, policy.pageSize); found = r.listings; sweep.total = r.total; }
        else found = await sources.scraped(keyword, mp as "TEMU_US" | "ALIEXPRESS_US" | "TIKTOK_US");
        for (const l of found) listings.push({ ...l, keyword });
        sweep.listings = found.length;
      } catch (e) {
        sweep.status = e instanceof SourceNotConfiguredError ? "NOT_CONFIGURED" : "FAILED";
        sweep.error = (e instanceof Error ? e.message : String(e)).split("\n")[0]!.slice(0, 240);
      }
      sweeps.push(sweep);
      onProgress?.(sweep, sweeps.length, total);
    }
  }
  return { listings, sweeps };
}

// ─── Analysis (pure) ─────────────────────────────────────────────────────────

export type CatalogVerdict = "CANDIDATO" | "VIGILAR" | "DESCARTAR";
export type CatalogFlag = "AMAZON_RETAIL" | "PRICE_WAR" | "LOW_PRICE" | "LOW_RATING" | "SINGLE_MARKETPLACE" | "NO_SUPPLY" | "NO_FULFILMENT_FEE" | "NO_CEILING";

export const FLAG_LABEL: Record<CatalogFlag, string> = {
  AMAZON_RETAIL: "Amazon vende el producto",
  PRICE_WAR: "Guerra de precios en EE. UU.",
  LOW_PRICE: "Precio bajo: las tarifas se comen el margen",
  LOW_RATING: "Valoración baja: hueco de calidad",
  SINGLE_MARKETPLACE: "Solo en un marketplace",
  NO_SUPPLY: "Sin precio de origen (China)",
  NO_FULFILMENT_FEE: "Margen sin tarifa de envío",
  NO_CEILING: "Sin precio de venta en EE. UU.",
};

export interface MarketplacePresence {
  marketplace: CatalogMarketplace;
  listings: number;
  currency: string;
  minPrice: number | null;
  medianPrice: number | null;
  /** Median price in USD at the policy exchange rate (EU/UK with VAT, as the shopper pays). */
  medianPriceUsd: number | null;
  bestBsr: number | null;
  offers: number | null;
  reviews: number | null;
  rating: number | null;
  dailySales: number | null;
  favorites: number | null;
  amazonRetail: boolean;
  customizable: boolean;
  shipsFromCn: number;
}

export interface CatalogComponent { score: number | null; detail: string }

export interface CatalogProduct {
  key: string;
  title: string;
  keywords: string[];
  imageUrl: string | null;
  marketplaces: CatalogMarketplace[];
  presence: MarketplacePresence[];
  listings: Array<Pick<PresenceListing, "id" | "marketplace" | "title" | "currency" | "price" | "url" | "imageUrl" | "bsr" | "offers" | "reviews" | "rating" | "dailySales" | "favorites" | "shipsFrom" | "shipping" | "customizable" | "amazonRetail">>;
  economics: {
    ceilingUsd: number | null;
    ceilingFrom: CatalogMarketplace | null;
    floorUsd: number | null;
    floorFrom: CatalogMarketplace | null;
    arbitrageRatio: number | null;
    referralFee: number | null;
    fulfillmentFee: number | null;
    feeSource: string | null;
    landedCost: number | null;
    margin: number | null;
    estimated: true;
    assumptions: string[];
  };
  components: { demand: CatalogComponent; margin: CatalogComponent; competition: CatalogComponent; arbitrage: CatalogComponent; breadth: CatalogComponent };
  opportunities: string[];
  flags: CatalogFlag[];
  score: number;
  verdict: CatalogVerdict;
  reasons: string[];
  nextStep: string;
}

export interface CatalogAnalysis {
  policyVersion: string;
  inputHash: string;
  keywords: string[];
  products: CatalogProduct[];
  coverage: Array<{ marketplace: CatalogMarketplace; listings: number; products: number; reported: number | null; status: CatalogSweep["status"]; errors: string[]; medianPriceUsd: number | null }>;
  summary: {
    listings: number; products: number; multiMarketplace: number; candidates: number; watch: number; discarded: number;
    withMargin: number; arbitrage: number; euGaps: number; medianScore: number;
  };
}

const r2 = (x: number) => Math.round(x * 100) / 100;
const r4 = (x: number) => Math.round(x * 10_000) / 10_000;
const pct = (x: number) => `${(x * 100).toFixed(1).replace(".", ",")} %`;
const num1 = (x: number) => x.toFixed(1).replace(".", ",");
const usd = (x: number) => `${x.toFixed(2).replace(".", ",")} $`;
const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};
const maxOf = (xs: Array<number | undefined>) => { const v = xs.filter((x): x is number => x !== undefined); return v.length ? Math.max(...v) : null; };

function toUsd(price: number, currency: string, intel: IntelPolicy): number {
  const fx = intel.screening.fxPerUsd[currency as "USD" | "EUR" | "GBP"];
  return fx ? price / fx : price;
}

/** Cross-marketplace clustering: same ASIN → same product; otherwise the listing joins the product whose anchor title is most similar. */
function cluster(listings: CatalogListing[], policy: CatalogPolicy, intel: IntelPolicy): CatalogListing[][] {
  const rank = (m: CatalogMarketplace) => { const i = policy.anchorOrder.indexOf(m); return i < 0 ? 99 : i; };
  const sorted = [...listings].sort((a, b) => rank(a.marketplace) - rank(b.marketplace) || (a.bsr ?? Infinity) - (b.bsr ?? Infinity) || a.id.localeCompare(b.id));
  const toks = new Map(sorted.map((l) => [l.id, tokens(l.title, intel)]));
  const weights = idf([...toks.values()]);
  const groups: Array<{ anchor: string[]; members: CatalogListing[]; asins: Set<string>; ids: Set<string> }> = [];
  const byToken = new Map<string, number[]>();
  for (const l of sorted) {
    const t = toks.get(l.id)!;
    const asin = asinOf(l);
    let target = asin ? groups.findIndex((g) => g.asins.has(asin)) : -1;
    if (target >= 0 && groups[target]!.ids.has(l.id)) continue; // the same listing found by two keywords
    if (target < 0) {
      const candidates = new Set<number>();
      for (const w of t) for (const gi of byToken.get(w) ?? []) candidates.add(gi);
      let best = -1, bestSim = policy.matchSimilarity;
      for (const gi of [...candidates].sort((a, b) => a - b)) {
        const s = similarity(t, groups[gi]!.anchor, weights);
        if (s >= bestSim + (best < 0 ? 0 : 1e-12)) { best = gi; bestSim = s; }
      }
      target = best;
    }
    if (target < 0) {
      groups.push({ anchor: t, members: [], asins: new Set(), ids: new Set() });
      target = groups.length - 1;
      for (const w of t) byToken.set(w, [...(byToken.get(w) ?? []), target]);
    }
    const g = groups[target]!;
    if (g.ids.has(l.id)) continue;
    g.members.push(l); g.ids.add(l.id);
    if (asin) g.asins.add(asin);
  }
  return groups.map((g) => g.members);
}

function presenceOf(mp: CatalogMarketplace, ls: CatalogListing[], intel: IntelPolicy): MarketplacePresence {
  const prices = ls.map((l) => (l.price !== undefined ? l.price + (l.shipping ?? 0) : undefined)).filter((x): x is number => x !== undefined);
  const med = median(prices);
  const currency = ls[0]!.currency;
  const sales = ls.map((l) => l.dailySales).filter((x): x is number => x !== undefined);
  const bsrs = ls.map((l) => l.bsr).filter((x): x is number => x !== undefined);
  const ratings = ls.map((l) => l.rating).filter((x): x is number => x !== undefined);
  return {
    marketplace: mp, listings: ls.length, currency,
    minPrice: prices.length ? r2(Math.min(...prices)) : null,
    medianPrice: med === null ? null : r2(med),
    medianPriceUsd: med === null ? null : r2(toUsd(med, currency, intel)),
    bestBsr: bsrs.length ? Math.min(...bsrs) : null,
    offers: maxOf(ls.map((l) => l.offers)),
    reviews: mp === "EBAY_US" ? null : maxOf(ls.map((l) => l.reviews)), // eBay `reviews` is the seller's feedback, not the item's
    rating: ratings.length ? r2(Math.min(...ratings)) : null,
    dailySales: sales.length ? r2(sales.reduce((a, b) => a + b, 0)) : null,
    favorites: maxOf(ls.map((l) => l.favorites)),
    amazonRetail: ls.some((l) => l.amazonRetail),
    customizable: ls.some((l) => l.customizable),
    shipsFromCn: ls.filter((l) => l.shipsFrom === "CN").length,
  };
}

function analyzeProduct(members: CatalogListing[], searched: Set<CatalogMarketplace>, policy: CatalogPolicy, intel: IntelPolicy): CatalogProduct {
  const anchor = members[0]!;
  const byMp = new Map<CatalogMarketplace, CatalogListing[]>();
  for (const l of members) byMp.set(l.marketplace, [...(byMp.get(l.marketplace) ?? []), l]);
  const marketplaces = CATALOG_MARKETPLACES.filter((m) => byMp.has(m));
  const presence = marketplaces.map((m) => presenceOf(m, byMp.get(m)!, intel));
  const p = (m: CatalogMarketplace) => presence.find((x) => x.marketplace === m);
  const flags: CatalogFlag[] = [];
  const opportunities: string[] = [];
  const reasons: string[] = [];
  const C = policy.curves;

  // Retail ceiling (US shopper) and supply floor (China retail = upper bound of the factory cost)
  // eBay counts only for listings that ship from the US (a CN reseller is the floor, not the ceiling)
  const retailUsd = (m: CatalogMarketplace) => median((byMp.get(m) ?? []).filter((l) => l.price !== undefined && !(m === "EBAY_US" && l.shipsFrom === "CN"))
    .map((l) => toUsd(l.price! + (l.shipping ?? 0), l.currency, intel)));
  const ceilingFrom = policy.ceilingOrder.find((m) => retailUsd(m) !== null) ?? null;
  const ceilingUsd = ceilingFrom ? r2(retailUsd(ceilingFrom)!) : null;
  let floorUsd: number | null = null, floorFrom: CatalogMarketplace | null = null;
  for (const m of policy.floorMarketplaces) {
    const ls = (byMp.get(m) ?? []).filter((l) => l.price !== undefined && (m !== "EBAY_US" || l.shipsFrom === "CN"));
    for (const l of ls) {
      const v = toUsd(l.price! + (l.shipping ?? 0), l.currency, intel);
      if (floorUsd === null || v < floorUsd) { floorUsd = r2(v); floorFrom = m; }
    }
  }

  // Screening margin on the ceiling marketplace (SP-API fees when Amazon US gave them)
  const assumptions: string[] = [];
  let referral: number | null = null, fulfil: number | null = null, feeSource: string | null = null, landed: number | null = null, margin: number | null = null;
  if (ceilingUsd !== null && floorUsd !== null) {
    const amz = ceilingFrom === "AMAZON_US" ? (byMp.get("AMAZON_US") ?? []).find((l) => l.fees && l.price !== undefined) : undefined;
    const price = amz?.price ?? ceilingUsd;
    if (amz?.fees) {
      referral = amz.fees.referralFee; fulfil = amz.fees.fulfillmentFee; feeSource = amz.fees.source;
      assumptions.push(`tarifas de ${amz.fees.source} al precio de la Buy Box (${usd(price)})`);
    } else {
      referral = price * intel.screening.defaultReferralRate; fulfil = null; feeSource = "comisión por defecto";
      assumptions.push(`precio mediano de ${CATALOG_LABEL[ceilingFrom!]} (${usd(price)}) con comisión por defecto ${pct(intel.screening.defaultReferralRate)}, sin tarifa de envío`);
      flags.push("NO_FULFILMENT_FEE");
    }
    landed = floorUsd * intel.screening.landedFactor.US;
    assumptions.push(`coste aterrizado ≈ precio en ${CATALOG_LABEL[floorFrom!]} (${usd(floorUsd)}, techo del coste de fábrica) × ${intel.screening.landedFactor.US}`);
    margin = r4((price - referral - (fulfil ?? 0) - landed) / price);
    referral = r2(referral); landed = r2(landed);
  }
  if (floorUsd === null) flags.push("NO_SUPPLY");
  if (ceilingUsd === null) flags.push("NO_CEILING");

  // Demand: weighted mean of the signals present (weights renormalised); confidence = share of weight present
  const W = policy.demandWeights;
  const signals: Array<[number, number, string]> = [];
  const us = p("AMAZON_US");
  if (us?.bestBsr != null) signals.push([W.bsr, piecewise(us.bestBsr, C.bsr), `BSR ${us.bestBsr.toLocaleString("es-ES")} en Amazon US`]);
  const tk = p("TIKTOK_US");
  if (tk?.dailySales != null) signals.push([W.tiktok, piecewise(tk.dailySales, C.dailySales), `${Math.round(tk.dailySales)} ventas/día en TikTok Shop`]);
  const wm = p("WALMART_US");
  if (wm?.reviews != null) signals.push([W.walmart, piecewise(wm.reviews, C.walmartReviews), `${wm.reviews} reseñas en Walmart`]);
  const et = p("ETSY_US");
  if (et?.favorites != null) signals.push([W.etsy, piecewise(et.favorites, C.etsyFavorites), `${et.favorites} favoritos en Etsy`]);
  const cn = (["TEMU_US", "ALIEXPRESS_US"] as const).map(p).filter((x) => x?.dailySales != null).reduce((a, x) => a + x!.dailySales!, 0);
  if (cn > 0) signals.push([W.china, piecewise(cn, C.chinaDailySales), `${Math.round(cn)} ventas/día en Temu y AliExpress`]);
  const wSum = signals.reduce((a, s) => a + s[0], 0);
  const demandScore = wSum ? r4(signals.reduce((a, s) => a + s[0] * s[1], 0) / wSum) : null;
  const demand: CatalogComponent = {
    score: demandScore,
    detail: signals.length ? `${signals.map((s) => s[2]).join(" · ")} (señales con el ${pct(wSum)} del peso)` : "Ninguna señal de demanda: hace falta el Xray o ventas medidas",
  };

  // Competition (1 = easy): Amazon offers, sellers across marketplaces, Amazon Retail
  const comp: number[] = [];
  const compDetail: string[] = [];
  if (us?.offers != null) { comp.push(piecewise(us.offers, C.offers)); compDetail.push(`${us.offers} ofertas en Amazon US`); }
  const sellers = members.filter((l) => !(["TEMU_US", "ALIEXPRESS_US"] as string[]).includes(l.marketplace)).length;
  comp.push(piecewise(sellers, C.sellers)); compDetail.push(`${sellers} fichas de venta en EE. UU./UE`);
  let compScore = r4(comp.reduce((a, b) => a + b, 0) / comp.length);
  if (presence.some((x) => x.amazonRetail)) { flags.push("AMAZON_RETAIL"); compScore = r4(compScore * policy.amazonRetailFactor); compDetail.push("Amazon vende"); }
  const competition: CatalogComponent = { score: compScore, detail: compDetail.join(" · ") };

  // Arbitrage and breadth
  const ratio = ceilingUsd !== null && floorUsd !== null && floorUsd > 0 ? r2(ceilingUsd / floorUsd) : null;
  const arbitrage: CatalogComponent = ratio === null
    ? { score: null, detail: "Sin precio de venta y de origen a la vez" }
    : { score: r4(piecewise(ratio, C.arbitrage)), detail: `${CATALOG_LABEL[ceilingFrom!]} ${usd(ceilingUsd!)} frente a ${CATALOG_LABEL[floorFrom!]} ${usd(floorUsd!)}: ×${ratio.toFixed(2).replace(".", ",")}` };
  const breadth: CatalogComponent = { score: r4(piecewise(marketplaces.length, C.breadth)), detail: `${marketplaces.length} de ${searched.size} marketplaces barridos` };
  if (marketplaces.length === 1) flags.push("SINGLE_MARKETPLACE");

  let marginScore: number | null = null;
  if (margin !== null) {
    marginScore = piecewise(margin, C.margin);
    if (fulfil === null && feeSource === "comisión por defecto") marginScore = Math.min(marginScore, policy.noFulfilmentMarginCap);
    marginScore = r4(marginScore);
  }
  const marginC: CatalogComponent = margin === null
    ? { score: null, detail: floorUsd === null ? "Sin precio de origen: no hay margen de cribado" : "Sin precio de venta en EE. UU." }
    : { score: marginScore, detail: `Margen de cribado ${pct(margin)} (estimado) · ${assumptions.join(" · ")}` };

  // Flags and opportunities
  const usPrices = (["AMAZON_US", "WALMART_US", "TIKTOK_US", "EBAY_US"] as const).flatMap((m) => (byMp.get(m) ?? [])
    .filter((l) => l.price !== undefined && !(m === "EBAY_US" && l.shipsFrom === "CN")).map((l) => toUsd(l.price! + (l.shipping ?? 0), l.currency, intel)));
  const usMed = median(usPrices);
  if (usMed !== null && usPrices.length >= 3 && Math.min(...usPrices) / usMed < policy.flags.priceWarRatio) flags.push("PRICE_WAR");
  if (ceilingUsd !== null && ceilingUsd < policy.flags.lowPriceUsd) flags.push("LOW_PRICE");
  const minRating = presence.map((x) => x.rating).filter((x): x is number => x !== null);
  if (minRating.length && Math.min(...minRating) < policy.flags.lowRating) {
    flags.push("LOW_RATING");
    opportunities.push(`Valoración de ${Math.min(...minRating).toFixed(1).replace(".", ",")}: una versión mejorada tiene hueco (mirar reseñas 1-3★)`);
  }
  const usPresent = marketplaces.some((m) => ["AMAZON_US", "WALMART_US", "TIKTOK_US"].includes(m));
  const euSearched = AMAZON_EU.filter((m) => searched.has(m));
  const euMissing = euSearched.filter((m) => !byMp.has(m));
  const euGap = usPresent && euSearched.length > 0 && euMissing.length > 0;
  if (euGap) opportunities.push(`Vende en EE. UU. y no aparece en ${euMissing.map((m) => CATALOG_LABEL[m]).join(", ")}: hueco en Europa`);
  if (et?.customizable && ceilingUsd !== null && et.medianPriceUsd !== null) {
    opportunities.push(`Versión personalizable en Etsy a ${usd(et.medianPriceUsd)} (${et.medianPriceUsd > ceilingUsd ? "+" : ""}${pct(et.medianPriceUsd / ceilingUsd - 1)} sobre ${CATALOG_LABEL[ceilingFrom!]}): diferenciación por personalización`);
  }
  if (ratio !== null && ratio >= 3) opportunities.push(`Se vende ×${ratio.toFixed(1).replace(".", ",")} por encima del precio de China`);
  if (!usPresent && marketplaces.some((m) => m === "ETSY_US" || m === "EBAY_US") && !marketplaces.includes("AMAZON_US")) {
    opportunities.push("No está en Amazon US ni en Walmart: comprobar si hay demanda (Xray) antes de llevarlo allí");
  }

  // Score and verdict (missing components score 0, as in the Gatekeeper)
  const Wt = policy.weights;
  const score = Math.round(100 * (Wt.demand * (demand.score ?? 0) + Wt.margin * (marginC.score ?? 0) + Wt.competition * (competition.score ?? 0)
    + Wt.arbitrage * (arbitrage.score ?? 0) + Wt.breadth * (breadth.score ?? 0)) * 10) / 10;
  let verdict: CatalogVerdict = "VIGILAR";
  const V = policy.verdict;
  if (score < V.discard) { verdict = "DESCARTAR"; reasons.push(`puntuación ${num1(score)} < ${V.discard}`); }
  if (margin !== null && margin < V.killMargin) { verdict = "DESCARTAR"; reasons.push(`margen de cribado ${pct(margin)} < ${pct(V.killMargin)}`); }
  if (verdict !== "DESCARTAR") {
    if (score >= V.candidate && margin !== null && margin >= V.minMargin && !flags.includes("AMAZON_RETAIL") && demand.score !== null) {
      verdict = "CANDIDATO";
      reasons.push(`puntuación ${num1(score)} ≥ ${V.candidate}, margen de cribado ${pct(margin)} ≥ ${pct(V.minMargin)}, sin Amazon Retail`);
    } else {
      if (score < V.candidate) reasons.push(`puntuación ${num1(score)} < ${V.candidate}`);
      if (margin === null) reasons.push("sin margen de cribado");
      else if (margin < V.minMargin) reasons.push(`margen de cribado ${pct(margin)} < ${pct(V.minMargin)}`);
      if (flags.includes("AMAZON_RETAIL")) reasons.push("Amazon Retail en la ficha");
      if (demand.score === null) reasons.push("sin señal de demanda");
    }
  }
  const kw = [...new Set(members.map((l) => l.keyword))].sort();
  const nextStep = verdict === "CANDIDATO"
    ? `Subir el Xray de «${anchor.title.split(/[,(]/)[0]!.trim().slice(0, 60)}» y pasar la validación de 12 puntos con la cotización de fábrica`
    : verdict === "DESCARTAR"
      ? "Nada: se vuelve a mirar en el próximo barrido"
      : floorUsd === null ? "Buscar fábrica (radar de Alibaba y 1688) para tener precio de origen"
        : demand.score === null ? "Medir la demanda: Xray de Helium 10 o ventas de TikTok"
          : flags.includes("AMAZON_RETAIL") ? "Vigilar: si Amazon deja de vender, vuelve a ser candidato"
            : "Vigilar en el próximo barrido; afinar el margen con una cotización real";

  const imageUrl = members.find((l) => l.marketplace.startsWith("AMAZON_") && l.imageUrl)?.imageUrl ?? members.find((l) => l.imageUrl)?.imageUrl ?? null;
  return {
    key: sha256(members.map((l) => l.id).sort()).slice(0, 16),
    title: anchor.title, keywords: kw, imageUrl, marketplaces, presence,
    listings: members.map((l) => {
      const { keyword: _k, source: _s, bsrCategory: _b, fees: _f, sellerScore: _sc, ...rest } = l;
      return rest;
    }),
    economics: { ceilingUsd, ceilingFrom, floorUsd, floorFrom, arbitrageRatio: ratio, referralFee: referral, fulfillmentFee: fulfil, feeSource, landedCost: landed, margin, estimated: true, assumptions },
    components: { demand, margin: marginC, competition, arbitrage, breadth },
    opportunities, flags, score, verdict, reasons, nextStep,
  };
}

/** Analyses every product of a scan, one by one. Pure: the same listings and sweeps give the same analysis. */
export function analyzeCatalog(scan: CatalogScanResult, policy: CatalogPolicy = CATALOG_POLICY, intel: IntelPolicy = INTEL_POLICY): CatalogAnalysis {
  const listings = scan.listings.slice(0, policy.maxListings);
  const searched = new Set(scan.sweeps.filter((s) => s.status === "OK").map((s) => s.marketplace));
  const products = cluster(listings, policy, intel).map((g) => analyzeProduct(g, searched, policy, intel))
    .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
  const coverage = CATALOG_MARKETPLACES.filter((m) => scan.sweeps.some((s) => s.marketplace === m)).map((m) => {
    const sw = scan.sweeps.filter((s) => s.marketplace === m);
    const ls = listings.filter((l) => l.marketplace === m);
    const reported = sw.some((s) => s.total !== undefined) ? sw.reduce((a, s) => a + (s.total ?? 0), 0) : null;
    const status: CatalogSweep["status"] = sw.some((s) => s.status === "OK") ? "OK" : sw.some((s) => s.status === "FAILED") ? "FAILED" : "NOT_CONFIGURED";
    const med = median(ls.filter((l) => l.price !== undefined).map((l) => toUsd(l.price! + (l.shipping ?? 0), l.currency, intel)));
    return { marketplace: m, listings: ls.length, products: products.filter((p) => p.marketplaces.includes(m)).length, reported, status,
      errors: [...new Set(sw.filter((s) => s.error).map((s) => s.error!))], medianPriceUsd: med === null ? null : r2(med) };
  });
  const count = (v: CatalogVerdict) => products.filter((p) => p.verdict === v).length;
  return {
    policyVersion: policy.version,
    inputHash: sha256({ listings, sweeps: scan.sweeps, policy: policy.version, intel: intel.version }),
    keywords: [...new Set(scan.sweeps.map((s) => s.keyword))],
    products, coverage,
    summary: {
      listings: listings.length, products: products.length,
      multiMarketplace: products.filter((p) => p.marketplaces.length > 1).length,
      candidates: count("CANDIDATO"), watch: count("VIGILAR"), discarded: count("DESCARTAR"),
      withMargin: products.filter((p) => p.economics.margin !== null).length,
      arbitrage: products.filter((p) => (p.economics.arbitrageRatio ?? 0) >= 3).length,
      euGaps: products.filter((p) => p.opportunities.some((o) => o.includes("hueco en Europa"))).length,
      medianScore: median(products.map((p) => p.score)) ?? 0,
    },
  };
}

