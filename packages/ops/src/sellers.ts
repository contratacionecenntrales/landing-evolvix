/**
 * Analista de vendedores (policy `evolvix-sellers-2026.12`).
 *
 * Who sells, who is new, where they put their money, what works for them and what does not, and which niches and products
 * carry the most competition. Pure: the niches' Xray snapshots (every upload is a dated photo of page 1), the swarm's Meta ads
 * and TikTok Shop shops and the catalog scanner's products come in; seller profiles, lessons, niche competition and the
 * contested products come out, each conclusion with the figures it rests on.
 *
 * - Seller = the brand of the listing (or the Buy Box seller when the brand is missing or generic). Amazon (Amazon Basics,
 *   Amazon.com) is flagged apart: it is not a rival you can copy.
 * - New = seller age ≤ 12 months (Xray «Seller Age»), or, without it, its newest product created ≤ 12 months ago.
 * - Investment, by channel and with its evidence: Amazon PPC (sponsored rows), Meta ads (ads, longevity, angles, offers, funnel),
 *   TikTok Shop affiliates (creators, videos, commission), price (below the niche median or a cut between uploads) and reviews
 *   (review velocity). A channel the data does not cover is «sin dato», never «no invierte».
 * - Works / does not work: revenue between two uploads, the 90-day sales trend, the rating, a new seller's share, a price cut
 *   without more sales and leaving page 1. Mixed signals → stable. Nothing measured → no signal.
 * - Lessons: success rate of the sellers with a trait against those without it (correlation, never cause; the sample size goes
 *   with every lesson).
 * - Niche competition 0-100 (100 = hardest): concentration of the top 3, review moat, Amazon selling, ad intensity, sellers per
 *   listing, price war and how much of the revenue new sellers have taken (the open door). A missing component is left out and
 *   named.
 * No randomness, no clock: `now` is injected.
 */
import { piecewise, sha256, type Curve } from "@evolvix/gatekeeper";

export const SELLER_POLICY = {
  version: "evolvix-sellers-2026.12",
  top: 10,
  newMonths: 12,
  genericBrands: ["generic", "unbranded", "na", "none", "unknown", "nobrand"],
  amazon: /^amazon(\s|$|\.com|basics)/i,
  outcome: {
    revenueUp: 0.15, revenueDown: -0.15, trendUp: 0.1, trendDown: -0.05, minRating: 4.0, newShare: 0.05,
    priceCut: 0.1, cutWithoutSales: 0.02,
  },
  investment: {
    priceBelow: { high: 0.85, medium: 0.95 }, premium: 1.1,
    reviewsPerMonth: { low: 10, medium: 30, high: 100 },
    creators: { medium: 10, high: 50 },
    metaAds: { medium: 3, high: 5 },
  },
  /** Confidence of a lesson by its smaller group (with / without the trait). */
  lessons: { minGroup: 2, minLift: 0.2, confidence: { medium: 8, high: 20 } },
  competition: {
    weights: { concentration: 20, moat: 25, amazon: 10, ads: 15, hijack: 10, priceWar: 10, closedDoor: 10 },
    curves: {
      top3Share: [[0.3, 0], [0.8, 1]] as Curve,
      medianReviews: [[100, 0], [3000, 1]] as Curve,
      sponsoredShare: [[0, 0], [0.4, 1]] as Curve,
      adSellerShare: [[0, 0], [0.5, 1]] as Curve,
      activeSellers: [[1, 0], [8, 1]] as Curve,
      priceDrop: [[0, 0], [0.1, 1]] as Curve,
      newShare: [[0, 1], [0.15, 0]] as Curve,
    },
    levels: { high: 60, medium: 40 },
  },
  contestedProducts: 15,
  /** Two niches whose page 1 shares this much of the smaller one's ASINs are the same market uploaded twice: counted once. */
  sameNicheOverlap: 0.6,
  /** Names that lose when choosing which copy of a niche represents it. */
  testNames: /e2e|prueba|test/i,
} as const;
export type SellerPolicy = typeof SELLER_POLICY;

// ---- input ----
export interface SellerListingRow {
  asin: string; title: string | null; brand: string | null; seller: string | null; sellerCountry: string | null; fulfillment: string | null;
  price: number | null; monthlySales: number | null; monthlyRevenue: number | null; bsr: number | null; reviews: number | null; rating: number | null;
  reviewVelocity: number | null; activeSellers: number | null; salesTrend90d: number | null; createdAt: string | null; sellerAgeMonths: number | null;
  sponsored: boolean;
}
export interface SellerNicheInput {
  projectId: string; name: string; marketplace: string | null;
  products: Array<{ id: string; name: string; stage: string }>;
  snapshots: Array<{ importId: string; at: string; rows: SellerListingRow[] }>;
}
export interface SellerAdInput {
  id: string; pageName: string; domain: string; title: string; days: number; winner: boolean; variants: number;
  angles: string[]; offers: string[]; funnel: string; countries: string[]; missionId: string; at: string;
}
export interface SellerShopInput {
  id: string; shopName: string; title: string; market: string; price: number | null; sales7d: number; salesPrev7d: number;
  creators: number; videos: number; commissionRate: number | null; missionId: string; at: string;
}
export interface SellerCatalogInput {
  id: string; scanId: string; title: string; competition: number | null; detail: string; marketplaces: string[]; listings: number;
  amazonRetail: boolean; verdict: string; score: number;
}
export interface SellerIntelInput {
  now: string;
  niches: SellerNicheInput[];
  ads: SellerAdInput[];
  shops: SellerShopInput[];
  catalog: SellerCatalogInput[];
  /** Did the swarm look at Meta / TikTok at all? (no ads with no search is «sin dato», not «no invierte») */
  coverage: { meta: boolean; tiktok: boolean };
}

// ---- output ----
export type SellerStage = "NUEVO" | "ESTABLECIDO" | "AMAZON";
export type SellerOutcome = "FUNCIONA" | "NO_FUNCIONA" | "ESTABLE" | "SIN_SEÑAL";
export type InvestmentChannel = "PPC_AMAZON" | "META" | "TIKTOK" | "PRECIO" | "RESEÑAS";
export type InvestmentLevel = 0 | 1 | 2 | 3;
export interface SellerInvestment { channel: InvestmentChannel; level: InvestmentLevel | null; evidence: string }
export interface SellerListing {
  projectId: string; niche: string; asin: string; title: string | null; price: number | null; revenue: number | null; sales: number | null;
  reviews: number | null; rating: number | null; reviewVelocity: number | null; trend90d: number | null; productAgeMonths: number | null;
  share: number | null; priceIndex: number | null; rank: number | null; sponsored: boolean; activeSellers: number | null; fulfillment: string | null;
  delta: { from: string; to: string; revenue: number | null; price: number | null; reviews: number | null } | null;
  entered: boolean; dropped: boolean;
}
export interface SellerProfile {
  key: string; name: string; sellers: string[]; country: string | null; fulfillment: string[]; stage: SellerStage;
  sellerAgeMonths: number | null; newestProductMonths: number | null; niches: string[];
  listings: SellerListing[];
  totals: { revenue: number; sales: number; reviews: number; reviewVelocity: number; rating: number | null; trend90d: number | null; priceIndex: number | null; revenueDelta: number | null; share: number | null };
  investments: SellerInvestment[];
  ads: { count: number; winners: number; maxDays: number; angles: string[]; offers: string[]; funnels: string[]; ids: string[] };
  tiktok: { shops: number; creators: number; videos: number; commission: number | null; sales7d: number; ids: string[] };
  outcome: SellerOutcome;
  works: string[]; fails: string[];
  summary: string;
}
export interface SellerLesson {
  trait: string; effect: "AYUDA" | "PERJUDICA"; withN: number; withWorks: number; withoutN: number; withoutWorks: number; lift: number;
  confidence: "BAJA" | "MEDIA" | "ALTA"; statement: string; sellers: string[];
}
export interface NicheCompetition {
  projectId: string; name: string; marketplace: string | null; snapshots: number; lastAt: string | null;
  topRevenue: number; sellers: number; top3Share: number | null; hhi: number | null; medianReviews: number | null; amazonRetail: boolean;
  sponsoredShare: number | null; adSellerShare: number | null; avgActiveSellers: number | null; medianPriceChange: number | null;
  newShare: number | null; entrants: string[]; dropped: string[];
  components: Record<keyof SellerPolicy["competition"]["weights"], number | null>;
  missing: string[];
  score: number; level: "ALTA" | "MEDIA" | "BAJA";
  reasons: string[]; openDoor: string;
  products: Array<{ id: string; name: string; stage: string }>;
}
export interface ContestedProduct {
  source: "PIPELINE" | "ESCANER"; id: string; name: string; niche: string | null; competition: number; level: "ALTA" | "MEDIA" | "BAJA"; detail: string; href: string;
}
export interface OutsideInvestor {
  name: string; aliases: string[]; channels: Array<"META" | "TIKTOK">; ads: number; maxDays: number; funnels: string[]; domains: string[];
  products: number; creators: number; sales7d: number; detail: string;
}
export interface SellerIntelReport {
  policyVersion: string; inputHash: string; generatedAt: string;
  sellers: SellerProfile[];
  newcomers: { working: string[]; failing: string[]; playbook: Array<{ channel: InvestmentChannel; label: string; used: number; of: number }> };
  lessons: SellerLesson[];
  niches: NicheCompetition[];
  contested: ContestedProduct[];
  outsiders: OutsideInvestor[];
  dataNotes: string[];
  summary: {
    sellers: number; newSellers: number; works: number; fails: number; stable: number; noSignal: number; amazon: number;
    niches: number; highCompetition: number; advertisers: number; outsiders: number; revenue: number;
  };
}

export const CHANNEL_LABEL: Record<InvestmentChannel, string> = {
  PPC_AMAZON: "PPC de Amazon", META: "Anuncios en Meta", TIKTOK: "Afiliados de TikTok Shop", PRECIO: "Precio", RESEÑAS: "Reseñas",
};
export const FUNNEL_LABEL: Record<string, string> = {
  AMAZON: "su ficha de Amazon", TIKTOK_SHOP: "TikTok Shop", SHOPIFY_STORE: "su tienda propia (Shopify)", MARKETPLACE_OTHER: "otro marketplace", UNKNOWN: "su web",
};
const funnelText = (fs: string[]) => [...new Set(fs.map((f) => FUNNEL_LABEL[f] ?? f))].join(" y ") || "—";
export const LEVEL_LABEL = ["Nada", "Baja", "Media", "Alta"] as const;
export const OUTCOME_LABEL: Record<SellerOutcome, string> = { FUNCIONA: "Le funciona", NO_FUNCIONA: "No le funciona", ESTABLE: "Estable", SIN_SEÑAL: "Sin señal" };
export const STAGE_LABEL: Record<SellerStage, string> = { NUEVO: "Nuevo", ESTABLECIDO: "Establecido", AMAZON: "Amazon" };

// ---- helpers ----
const words = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").split(/[^a-z0-9]+/).filter(Boolean);
const norm = (s: string) => words(s).join("");
const r4 = (x: number) => Math.round(x * 1e4) / 1e4;
const pct = (x: number) => `${(Math.round(x * 1000) / 10).toLocaleString("es-ES")} %`;
const money = (x: number) => `${Math.round(x).toLocaleString("es-ES")} $`;
const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};
const mode = <T>(xs: T[]): T | null => {
  const c = new Map<T, number>();
  for (const x of xs) c.set(x, (c.get(x) ?? 0) + 1);
  return [...c.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])))[0]?.[0] ?? null;
};
const monthsBetween = (fromIso: string, toIso: string) => {
  const a = new Date(fromIso), b = new Date(toIso);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return null;
  return Math.max(0, (b.getTime() - a.getTime()) / (30.44 * 86_400_000));
};
const weighted = (pairs: Array<[number | null, number]>) => {
  const ok = pairs.filter((p): p is [number, number] => p[0] !== null && p[1] > 0);
  const w = ok.reduce((a, p) => a + p[1], 0);
  return w ? ok.reduce((a, p) => a + p[0] * p[1], 0) / w : null;
};

export function isAmazonSeller(row: Pick<SellerListingRow, "brand" | "seller">, policy: SellerPolicy = SELLER_POLICY): boolean {
  return [row.brand, row.seller].some((x) => !!x && policy.amazon.test(x.trim()));
}

/** Seller identity: the brand, or the Buy Box seller when the brand is missing or generic. */
export function sellerKey(row: Pick<SellerListingRow, "brand" | "seller" | "asin">, policy: SellerPolicy = SELLER_POLICY): { key: string; name: string } {
  if (isAmazonSeller(row, policy)) return { key: "amazon", name: "Amazon" };
  const brand = row.brand?.trim() ?? "";
  if (brand && !(policy.genericBrands as readonly string[]).includes(norm(brand))) return { key: norm(brand), name: brand };
  const seller = row.seller?.trim() ?? "";
  if (seller) return { key: `seller-${norm(seller)}`, name: `${seller}${brand ? ` (${brand})` : ""}` };
  return { key: `asin-${row.asin.toLowerCase()}`, name: `${brand || "Sin marca"} · ${row.asin}` };
}

/** Does an advertiser page / TikTok shop belong to the brand? Leading words, joined name or landing domain. */
export function sameBrand(brand: string, other: string, domain = ""): boolean {
  const b = words(brand), o = words(other);
  if (!b.length || !o.length) return false;
  if (b.every((w, i) => o[i] === w)) return true;
  const bj = b.join("");
  if (bj.length >= 5 && (o.join("") === bj || o.join("").startsWith(bj))) return true;
  const d = norm(domain.split(".").slice(0, -1).join(".") || domain);
  return bj.length >= 5 && d.length > 0 && d.includes(bj);
}

const organicTop = (rows: SellerListingRow[], n: number) => rows.filter((r) => !r.sponsored && r.asin)
  .sort((a, b) => (b.monthlyRevenue ?? 0) - (a.monthlyRevenue ?? 0) || a.asin.localeCompare(b.asin)).slice(0, n);

/**
 * The same market uploaded into several niches (copies, tests) would count its sellers twice. Niches whose page-1 ASINs overlap
 * by ≥ `sameNicheOverlap` (shared ASINs / ASINs of the smaller page) are merged: the representative is the copy without a test name with the most uploads, and the
 * uploads of all the copies join it (identical uploads count once, at their earliest date).
 */
export function mergeSameNiches(niches: SellerNicheInput[], policy: SellerPolicy = SELLER_POLICY): { niches: SellerNicheInput[]; merged: Array<{ kept: string; copies: number }> } {
  const asins = (n: SellerNicheInput) => new Set(n.snapshots.flatMap((s) => s.rows.map((r) => r.asin)));
  const order = [...niches].sort((a, b) => Number(policy.testNames.test(a.name)) - Number(policy.testNames.test(b.name))
    || b.snapshots.length - a.snapshots.length || a.name.localeCompare(b.name) || a.projectId.localeCompare(b.projectId));
  const groups: Array<{ rep: SellerNicheInput; set: Set<string>; members: SellerNicheInput[] }> = [];
  for (const n of order) {
    const set = asins(n);
    const g = set.size ? groups.find((x) => {
      const inter = [...set].filter((a) => x.set.has(a)).length;
      return inter / Math.min(set.size, x.set.size) >= policy.sameNicheOverlap;
    }) : undefined;
    if (g) g.members.push(n); else groups.push({ rep: n, set, members: [n] });
  }
  const fingerprint = (rows: SellerListingRow[]) => sha256([...rows].map((r) => [r.asin, r.price, r.monthlyRevenue, r.reviews, r.salesTrend90d]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))));
  return {
    niches: groups.map((g) => {
      if (g.members.length === 1) return g.rep;
      const snaps = new Map<string, SellerNicheInput["snapshots"][number]>();
      for (const s of g.members.flatMap((m) => m.snapshots).sort((a, b) => a.at.localeCompare(b.at) || a.importId.localeCompare(b.importId))) {
        const f = fingerprint(s.rows);
        if (!snaps.has(f)) snaps.set(f, s);
      }
      return { ...g.rep, snapshots: [...snaps.values()] };
    }),
    merged: groups.filter((g) => g.members.length > 1).map((g) => ({ kept: g.rep.name, copies: g.members.length - 1 })),
  };
}

// ---- engine ----
export function sellerIntel(raw: SellerIntelInput, policy: SellerPolicy = SELLER_POLICY): SellerIntelReport {
  const O = policy.outcome, I = policy.investment;
  const inputHash = sha256(raw);
  const dataNotes: string[] = [];
  const { niches: uniqueNiches, merged } = mergeSameNiches(raw.niches, policy);
  for (const m of merged) dataNotes.push(`${m.kept}: ${m.copies} nicho(s) más con la misma primera página se cuentan una vez (sus exports se suman a este).`);
  const input: SellerIntelInput = { ...raw, niches: uniqueNiches };

  // 1 · listings per seller (latest snapshot of each niche + listings that left page 1)
  type Acc = { key: string; names: string[]; sellers: Set<string>; countries: string[]; fulfillment: Set<string>; ages: number[]; created: number[]; rows: SellerListing[]; amazon: boolean };
  const acc = new Map<string, Acc>();
  const nicheMeta = new Map<string, { medianPrice: number | null; topRevenue: number; hasSponsored: boolean }>();
  for (const niche of input.niches) {
    const snaps = [...niche.snapshots].sort((a, b) => a.at.localeCompare(b.at) || a.importId.localeCompare(b.importId));
    const last = snaps.at(-1);
    if (!last) { dataNotes.push(`${niche.name}: sin ningún Xray (no hay vendedores que analizar).`); continue; }
    if (snaps.length < 2) dataNotes.push(`${niche.name}: un solo Xray (${last.at.slice(0, 10)}); con un segundo export se mide quién gana o pierde ventas y quién baja precios.`);
    const first = snaps[0]!;
    const prev = snaps.at(-2) ?? null;
    const top = organicTop(last.rows, policy.top);
    const topRevenue = top.reduce((a, r) => a + (r.monthlyRevenue ?? 0), 0);
    const medianPrice = median(top.map((r) => r.price).filter((x): x is number => x !== null));
    const hasSponsored = snaps.some((s) => s.rows.some((r) => r.sponsored));
    nicheMeta.set(niche.projectId, { medianPrice, topRevenue, hasSponsored });
    const firstAsins = new Set(first.rows.map((r) => r.asin));
    const ranks = new Map(top.map((r, i) => [r.asin, i + 1]));
    const add = (r: SellerListingRow, at: string, dropped: boolean) => {
      const id = sellerKey(r, policy);
      const a = acc.get(id.key) ?? { key: id.key, names: [], sellers: new Set<string>(), countries: [], fulfillment: new Set<string>(), ages: [], created: [], rows: [], amazon: false };
      a.names.push(id.name);
      if (r.seller) a.sellers.add(r.seller);
      if (r.sellerCountry) a.countries.push(r.sellerCountry.toUpperCase());
      if (r.fulfillment) a.fulfillment.add(r.fulfillment.toUpperCase());
      if (r.sellerAgeMonths !== null) a.ages.push(r.sellerAgeMonths);
      const productAge = r.createdAt ? monthsBetween(r.createdAt, input.now) : null;
      if (productAge !== null) a.created.push(productAge);
      a.amazon ||= isAmazonSeller(r, policy);
      const before = prev && !dropped ? prev.rows.find((x) => x.asin === r.asin) : null;
      const rel = (now: number | null, then: number | null | undefined) => (now !== null && then != null && then > 0 ? r4(now / then - 1) : null);
      a.rows.push({
        projectId: niche.projectId, niche: niche.name, asin: r.asin, title: r.title, price: r.price, revenue: r.monthlyRevenue, sales: r.monthlySales,
        reviews: r.reviews, rating: r.rating, reviewVelocity: r.reviewVelocity, trend90d: r.salesTrend90d,
        productAgeMonths: productAge === null ? null : Math.round(productAge * 10) / 10,
        share: !dropped && topRevenue > 0 && r.monthlyRevenue !== null && ranks.has(r.asin) ? r4(r.monthlyRevenue / topRevenue) : null,
        priceIndex: medianPrice && r.price !== null ? r4(r.price / medianPrice) : null,
        rank: dropped ? null : ranks.get(r.asin) ?? null, sponsored: r.sponsored, activeSellers: r.activeSellers, fulfillment: r.fulfillment,
        delta: before ? { from: prev!.at, to: at, revenue: rel(r.monthlyRevenue, before.monthlyRevenue), price: rel(r.price, before.price), reviews: rel(r.reviews, before.reviews) } : null,
        entered: snaps.length > 1 && !firstAsins.has(r.asin), dropped,
      });
      acc.set(id.key, a);
    };
    for (const r of last.rows.filter((x) => !x.sponsored && x.asin)) add(r, last.at, false);
    // listings seen in an earlier upload and gone from page 1 now
    const lastAsins = new Set(last.rows.map((r) => r.asin));
    const gone = new Map<string, { row: SellerListingRow; at: string }>();
    for (const s of snaps.slice(0, -1)) for (const r of s.rows) if (!r.sponsored && r.asin && !lastAsins.has(r.asin)) gone.set(r.asin, { row: r, at: s.at });
    for (const g of [...gone.values()].sort((a, b) => a.row.asin.localeCompare(b.row.asin))) add(g.row, g.at, true);
  }

  // 2 · ads and shops matched to sellers
  const brandOf = (a: Acc) => mode(a.names) ?? a.key;
  const matchable = [...acc.values()].filter((a) => !a.amazon && !a.key.startsWith("asin-"));
  const owner = (name: string, domain: string, list: Acc[]) => list.find((a) => [brandOf(a), ...a.sellers].some((b) => sameBrand(b, name, domain))) ?? null;
  const adsBy = new Map<string, SellerAdInput[]>(), shopsBy = new Map<string, SellerShopInput[]>();
  const outsideAds = new Map<string, SellerAdInput[]>(), outsideShops = new Map<string, SellerShopInput[]>();
  for (const ad of [...input.ads].sort((a, b) => a.id.localeCompare(b.id))) {
    const o = owner(ad.pageName, ad.domain, matchable);
    const m = o ? adsBy : outsideAds;
    const k = o ? o.key : ad.pageName;
    m.set(k, [...(m.get(k) ?? []), ad]);
  }
  for (const sh of [...input.shops].sort((a, b) => a.id.localeCompare(b.id))) {
    if (!sh.shopName) continue;
    const o = owner(sh.shopName, "", matchable);
    const m = o ? shopsBy : outsideShops;
    const k = o ? o.key : sh.shopName;
    m.set(k, [...(m.get(k) ?? []), sh]);
  }
  if (!input.coverage.meta) dataNotes.push("Ninguna misión del enjambre ha leído la biblioteca de anuncios de Meta: la inversión en Meta sale «sin dato».");
  if (!input.coverage.tiktok) dataNotes.push("Ninguna misión del enjambre ha leído TikTok Shop: los afiliados salen «sin dato».");
  if (!input.niches.some((n) => nicheMeta.get(n.projectId)?.hasSponsored)) dataNotes.push("Los Xray no marcan productos patrocinados: el PPC de Amazon de cada vendedor sale «sin dato» (exporta Xray con la columna «Sponsored»).");

  // 3 · profiles
  const sellers: SellerProfile[] = [...acc.values()].map((a) => {
    const live = a.rows.filter((r) => !r.dropped);
    const name = a.amazon ? "Amazon" : brandOf(a);
    const revenue = live.reduce((s, r) => s + (r.revenue ?? 0), 0);
    const sellerAge = a.ages.length ? Math.max(...a.ages) : null;
    const newest = a.created.length ? Math.round(Math.min(...a.created) * 10) / 10 : null;
    const stage: SellerStage = a.amazon ? "AMAZON" : (sellerAge !== null ? sellerAge <= policy.newMonths : newest !== null && newest <= policy.newMonths) ? "NUEVO" : "ESTABLECIDO";
    const rating = weighted(live.map((r) => [r.rating, r.reviews ?? 0]));
    const trend = weighted(live.map((r) => [r.trend90d, r.revenue ?? 0]));
    const priceIndex = weighted(live.map((r) => [r.priceIndex, r.revenue ?? 1]));
    const withDelta = live.filter((r) => r.delta?.revenue != null);
    const before = withDelta.reduce((s, r) => s + (r.revenue ?? 0) / (1 + r.delta!.revenue!), 0);
    const now = withDelta.reduce((s, r) => s + (r.revenue ?? 0), 0);
    const revenueDelta = withDelta.length && before > 0 ? r4(now / before - 1) : null;
    const priceCut = Math.min(0, ...live.map((r) => r.delta?.price ?? 0));
    const shares = live.map((r) => r.share).filter((x): x is number => x !== null);
    const share = shares.length ? r4(Math.max(...shares)) : null;
    const velocity = live.reduce((s, r) => s + (r.reviewVelocity ?? 0), 0);
    const hasVelocity = live.some((r) => r.reviewVelocity !== null);
    const sponsoredKnown = live.some((r) => nicheMeta.get(r.projectId)?.hasSponsored);
    const sponsored = live.filter((r) => r.sponsored).length;
    const ads = adsBy.get(a.key) ?? [];
    const shops = shopsBy.get(a.key) ?? [];
    const creators = shops.reduce((s, x) => s + x.creators, 0);
    const commissions = shops.map((s) => s.commissionRate).filter((x): x is number => x !== null);

    // where they put the money
    const investments: SellerInvestment[] = [];
    investments.push(sponsoredKnown
      ? { channel: "PPC_AMAZON", level: sponsored >= 2 ? 3 : sponsored === 1 ? 2 : 0, evidence: sponsored ? `${sponsored} anuncio(s) patrocinado(s) en la primera página` : "Ningún patrocinado en la primera página del Xray" }
      : { channel: "PPC_AMAZON", level: null, evidence: "El Xray no marca patrocinados" });
    if (!input.coverage.meta) investments.push({ channel: "META", level: null, evidence: "El enjambre no ha leído Meta" });
    else if (!ads.length) investments.push({ channel: "META", level: 0, evidence: "Ningún anuncio activo con su marca en la biblioteca de Meta" });
    else {
      const maxDays = Math.max(...ads.map((x) => x.days));
      const winners = ads.filter((x) => x.winner).length;
      const level: InvestmentLevel = ads.length >= I.metaAds.high || (winners > 0 && ads.length >= I.metaAds.medium) ? 3 : ads.length >= I.metaAds.medium || winners > 0 ? 2 : 1;
      const angles = mode(ads.flatMap((x) => x.angles));
      investments.push({ channel: "META", level, evidence: `${ads.length} anuncio(s) («${ads[0]!.pageName}»), el más antiguo lleva ${maxDays} días${winners ? `, ${winners} ganador(es)` : ""}${angles ? `; ángulo ${angles.toLowerCase()}` : ""}; llevan a ${funnelText(ads.map((x) => x.funnel))}` });
    }
    if (!input.coverage.tiktok) investments.push({ channel: "TIKTOK", level: null, evidence: "El enjambre no ha leído TikTok Shop" });
    else if (!shops.length) investments.push({ channel: "TIKTOK", level: 0, evidence: "Sin tienda con su marca en TikTok Shop" });
    else investments.push({
      channel: "TIKTOK", level: creators >= I.creators.high ? 3 : creators >= I.creators.medium ? 2 : 1,
      evidence: `${creators} creadores y ${shops.reduce((s, x) => s + x.videos, 0)} vídeos en ${shops.length} producto(s)${commissions.length ? `, comisión ${pct(Math.max(...commissions))}` : ""}`,
    });
    const priceLevel: InvestmentLevel = priceCut <= -O.priceCut ? 3 : priceIndex !== null && priceIndex <= I.priceBelow.high ? 3 : priceIndex !== null && priceIndex <= I.priceBelow.medium ? 2 : 0;
    investments.push({
      channel: "PRECIO", level: priceIndex === null && priceCut === 0 ? null : priceLevel,
      evidence: [
        priceIndex !== null ? (priceIndex < 1 ? `${pct(1 - priceIndex)} por debajo de la mediana del nicho` : priceIndex > I.premium ? `precio premium: ${pct(priceIndex - 1)} por encima de la mediana` : "en la mediana del nicho") : null,
        priceCut < 0 ? `bajó el precio ${pct(-priceCut)} entre exports` : null,
      ].filter(Boolean).join(" · ") || "sin precio",
    });
    investments.push({
      channel: "RESEÑAS", level: !hasVelocity ? null : velocity >= I.reviewsPerMonth.high ? 3 : velocity >= I.reviewsPerMonth.medium ? 2 : velocity >= I.reviewsPerMonth.low ? 1 : 0,
      evidence: hasVelocity ? `${Math.round(velocity)} reseñas nuevas al mes` : "El Xray no trae la velocidad de reseñas",
    });

    // does it work?
    const works: string[] = [], fails: string[] = [];
    const allDropped = a.rows.length > 0 && live.length === 0;
    if (allDropped) fails.push(`Salió de la primera página (${a.rows.map((r) => r.niche).filter((x, i, s) => s.indexOf(x) === i).join(", ")})`);
    if (revenueDelta !== null && revenueDelta >= O.revenueUp) works.push(`Factura un ${pct(revenueDelta)} más que en el export anterior`);
    if (revenueDelta !== null && revenueDelta <= O.revenueDown) fails.push(`Factura un ${pct(-revenueDelta)} menos que en el export anterior`);
    if (trend !== null && trend >= O.trendUp && (rating === null || rating >= O.minRating)) works.push(`Ventas +${pct(trend)} en 90 días`);
    if (trend !== null && trend <= O.trendDown) fails.push(`Ventas ${pct(trend)} en 90 días`);
    if (rating !== null && rating < O.minRating && live.length) fails.push(`Valoración ${rating.toFixed(1).replace(".", ",")} (< ${O.minRating.toFixed(1).replace(".", ",")}): devoluciones y conversión en contra`);
    if (stage === "NUEVO" && share !== null && share >= O.newShare) works.push(`Con ${sellerAge ?? newest} meses ya tiene el ${pct(share)} de la facturación del top`);
    if (priceCut <= -O.priceCut && (revenueDelta === null || revenueDelta <= O.cutWithoutSales)) fails.push(`Bajó el precio ${pct(-priceCut)} y no vende más (${revenueDelta === null ? "sin dato de ventas" : `facturación ${revenueDelta >= 0 ? "+" : ""}${pct(revenueDelta)}`})`);
    const measured = revenueDelta !== null || trend !== null || (stage === "NUEVO" && share !== null);
    const outcome: SellerOutcome = allDropped ? "NO_FUNCIONA"
      : works.length > fails.length ? "FUNCIONA" : fails.length > works.length ? "NO_FUNCIONA"
      : measured || works.length ? "ESTABLE" : "SIN_SEÑAL";

    const spend = investments.filter((x) => (x.level ?? 0) >= 2).map((x) => CHANNEL_LABEL[x.channel].toLowerCase());
    const lastSeen = a.rows.reduce((x, r) => x + (r.revenue ?? 0), 0);
    const summary = `${STAGE_LABEL[stage]}${sellerAge !== null ? ` (${sellerAge} meses)` : ""} · ${allDropped ? `fuera de la primera página (facturaba ${money(lastSeen)}/mes)` : `${money(revenue)}/mes en ${live.length} ficha(s)`} · ` +
      `${spend.length ? `invierte en ${spend.join(", ")}` : "sin inversión visible en los datos"} · ${OUTCOME_LABEL[outcome].toLowerCase()}` +
      `${(outcome === "FUNCIONA" ? works : outcome === "NO_FUNCIONA" ? fails : [])[0] ? `: ${(outcome === "FUNCIONA" ? works : fails)[0]!.toLowerCase()}` : ""}.`;

    return {
      key: a.key, name, sellers: [...a.sellers].sort(), country: mode(a.countries), fulfillment: [...a.fulfillment].sort(), stage,
      sellerAgeMonths: sellerAge, newestProductMonths: newest, niches: [...new Set(a.rows.map((r) => r.niche))].sort(),
      listings: [...a.rows].sort((x, y) => Number(x.dropped) - Number(y.dropped) || (y.revenue ?? 0) - (x.revenue ?? 0) || x.asin.localeCompare(y.asin)),
      totals: { revenue: Math.round(revenue * 100) / 100, sales: live.reduce((s, r) => s + (r.sales ?? 0), 0), reviews: live.reduce((s, r) => s + (r.reviews ?? 0), 0), reviewVelocity: velocity,
        rating: rating === null ? null : r4(rating), trend90d: trend === null ? null : r4(trend), priceIndex: priceIndex === null ? null : r4(priceIndex), revenueDelta, share },
      investments,
      ads: { count: ads.length, winners: ads.filter((x) => x.winner).length, maxDays: ads.length ? Math.max(...ads.map((x) => x.days)) : 0,
        angles: [...new Set(ads.flatMap((x) => x.angles))].sort(), offers: [...new Set(ads.flatMap((x) => x.offers))].sort(), funnels: [...new Set(ads.map((x) => x.funnel))].sort(), ids: ads.map((x) => x.id) },
      tiktok: { shops: shops.length, creators, videos: shops.reduce((s, x) => s + x.videos, 0), commission: commissions.length ? Math.max(...commissions) : null, sales7d: shops.reduce((s, x) => s + x.sales7d, 0), ids: shops.map((x) => x.id) },
      outcome, works, fails, summary,
    };
  }).sort((x, y) => y.totals.revenue - x.totals.revenue || x.key.localeCompare(y.key));

  // 4 · lessons: success rate with the trait vs without it (Amazon apart)
  const pop = sellers.filter((s) => s.stage !== "AMAZON" && s.outcome !== "SIN_SEÑAL");
  const lvl = (s: SellerProfile, c: InvestmentChannel) => s.investments.find((x) => x.channel === c)?.level ?? null;
  const traits: Array<[string, (s: SellerProfile) => boolean | null]> = [
    ["Logística FBA", (s) => (s.fulfillment.length ? s.fulfillment.every((f) => f.includes("FBA") || f === "AMZ") : null)],
    ["Precio por debajo de la mediana", (s) => (s.totals.priceIndex === null ? null : s.totals.priceIndex < I.priceBelow.medium)],
    ["Precio premium", (s) => (s.totals.priceIndex === null ? null : s.totals.priceIndex > I.premium)],
    ["Valoración ≥ 4,4", (s) => (s.totals.rating === null ? null : s.totals.rating >= 4.4)],
    ["Anuncios en Meta", (s) => { const l = lvl(s, "META"); return l === null ? null : l >= 1; }],
    ["Creadores en TikTok Shop", (s) => { const l = lvl(s, "TIKTOK"); return l === null ? null : l >= 1; }],
    ["PPC en la primera página", (s) => { const l = lvl(s, "PPC_AMAZON"); return l === null ? null : l >= 1; }],
    ["≥ 30 reseñas nuevas al mes", (s) => { const l = lvl(s, "RESEÑAS"); return l === null ? null : l >= 2; }],
    ["Bajó el precio entre exports", (s) => (s.listings.some((r) => r.delta) ? s.listings.some((r) => (r.delta?.price ?? 0) <= -O.priceCut) : null)],
    ["Vende desde China", (s) => (s.country ? s.country === "CN" : null)],
    ["Vendedor nuevo (≤ 12 meses)", (s) => s.stage === "NUEVO"],
  ];
  const L = policy.lessons;
  const lessons: SellerLesson[] = traits.flatMap(([trait, has]) => {
    const yes = pop.filter((s) => has(s) === true), no = pop.filter((s) => has(s) === false);
    if (yes.length < L.minGroup || no.length < L.minGroup) return [];
    const wy = yes.filter((s) => s.outcome === "FUNCIONA").length, wn = no.filter((s) => s.outcome === "FUNCIONA").length;
    const lift = r4(wy / yes.length - wn / no.length);
    if (Math.abs(lift) < L.minLift) return [];
    const n = Math.min(yes.length, no.length);
    return [{
      trait, effect: lift > 0 ? "AYUDA" : "PERJUDICA", withN: yes.length, withWorks: wy, withoutN: no.length, withoutWorks: wn, lift,
      confidence: n >= L.confidence.high ? "ALTA" : n >= L.confidence.medium ? "MEDIA" : "BAJA",
      statement: `${trait}: le funciona a ${wy} de ${yes.length} (${pct(wy / yes.length)}); sin ello, a ${wn} de ${no.length} (${pct(wn / no.length)}).`,
      sellers: yes.map((s) => s.name),
    } satisfies SellerLesson];
  }).sort((a, b) => Math.abs(b.lift) - Math.abs(a.lift) || a.trait.localeCompare(b.trait));
  if (pop.length < L.confidence.medium) dataNotes.push(`Las lecciones salen de ${pop.length} vendedores con señal: orientan, no prueban (correlación, no causa). Cada Xray nuevo las afina.`);

  // newcomers: who gets in and how
  const newbies = sellers.filter((s) => s.stage === "NUEVO");
  const working = newbies.filter((s) => s.outcome === "FUNCIONA");
  const playbook = (["PPC_AMAZON", "META", "TIKTOK", "PRECIO", "RESEÑAS"] as InvestmentChannel[]).map((c) => ({
    channel: c, label: CHANNEL_LABEL[c], used: working.filter((s) => (lvl(s, c) ?? 0) >= 1).length, of: working.length,
  }));

  // 5 · competition per niche
  const C = policy.competition;
  const bySeller = new Map(sellers.map((s) => [s.key, s]));
  const niches: NicheCompetition[] = input.niches.map((niche) => {
    const snaps = [...niche.snapshots].sort((a, b) => a.at.localeCompare(b.at) || a.importId.localeCompare(b.importId));
    const last = snaps.at(-1), prev = snaps.at(-2);
    const top = last ? organicTop(last.rows, policy.top) : [];
    const topRevenue = top.reduce((a, r) => a + (r.monthlyRevenue ?? 0), 0);
    const revBy = new Map<string, number>();
    for (const r of top) { const k = sellerKey(r, policy).key; revBy.set(k, (revBy.get(k) ?? 0) + (r.monthlyRevenue ?? 0)); }
    const shares = topRevenue > 0 ? [...revBy.values()].map((v) => v / topRevenue).sort((a, b) => b - a) : [];
    const top3Share = shares.length ? r4(shares.slice(0, 3).reduce((a, b) => a + b, 0)) : null;
    const hhi = shares.length ? r4(shares.reduce((a, s) => a + s * s, 0)) : null;
    const medianReviews = median(top.map((r) => r.reviews).filter((x): x is number => x !== null));
    const amazonRetail = top.some((r) => isAmazonSeller(r, policy));
    const hasSponsored = snaps.some((s) => s.rows.some((r) => r.sponsored));
    const sponsoredShare = hasSponsored && last ? r4(last.rows.filter((r) => r.sponsored).length / Math.max(1, last.rows.length)) : null;
    const keys = [...revBy.keys()].filter((k) => k !== "amazon");
    const adSellerShare = input.coverage.meta && keys.length ? r4(keys.filter((k) => (lvl(bySeller.get(k)!, "META") ?? 0) >= 1).length / keys.length) : null;
    const actives = top.map((r) => r.activeSellers).filter((x): x is number => x !== null);
    const avgActiveSellers = actives.length ? r4(actives.reduce((a, b) => a + b, 0) / actives.length) : null;
    const changes = prev ? top.map((r) => { const b = prev.rows.find((x) => x.asin === r.asin); return b?.price && r.price !== null ? r.price / b.price - 1 : null; }).filter((x): x is number => x !== null) : [];
    const medianPriceChange = changes.length ? r4(median(changes)!) : null;
    const newKeys = keys.filter((k) => bySeller.get(k)?.stage === "NUEVO");
    const newShare = topRevenue > 0 ? r4(newKeys.reduce((a, k) => a + (revBy.get(k) ?? 0), 0) / topRevenue) : null;
    const firstAsins = new Set(snaps[0]?.rows.map((r) => r.asin) ?? []);
    const lastAsins = new Set(last?.rows.map((r) => r.asin) ?? []);
    const entrants = snaps.length > 1 ? top.filter((r) => !firstAsins.has(r.asin)).map((r) => sellerKey(r, policy).name) : [];
    const dropped = snaps.length > 1 ? [...new Set(snaps.slice(0, -1).flatMap((s) => s.rows).filter((r) => !r.sponsored && !lastAsins.has(r.asin)).map((r) => sellerKey(r, policy).name))].sort() : [];

    const components: NicheCompetition["components"] = {
      concentration: top3Share === null ? null : r4(piecewise(top3Share, C.curves.top3Share)),
      moat: medianReviews === null ? null : r4(piecewise(medianReviews, C.curves.medianReviews)),
      amazon: last ? (amazonRetail ? 1 : 0) : null,
      ads: (() => {
        const parts = [sponsoredShare === null ? null : piecewise(sponsoredShare, C.curves.sponsoredShare), adSellerShare === null ? null : piecewise(adSellerShare, C.curves.adSellerShare)].filter((x): x is number => x !== null);
        return parts.length ? r4(parts.reduce((a, b) => a + b, 0) / parts.length) : null;
      })(),
      hijack: avgActiveSellers === null ? null : r4(piecewise(avgActiveSellers, C.curves.activeSellers)),
      priceWar: medianPriceChange === null ? null : r4(piecewise(Math.max(0, -medianPriceChange), C.curves.priceDrop)),
      closedDoor: newShare === null ? null : r4(piecewise(newShare, C.curves.newShare)),
    };
    const LABEL: Record<keyof typeof components, string> = {
      concentration: "concentración del top 3", moat: "foso de reseñas", amazon: "Amazon vendiendo", ads: "intensidad publicitaria",
      hijack: "vendedores por ficha", priceWar: "guerra de precios (hace falta un segundo Xray)", closedDoor: "puerta de entrada",
    };
    const keysC = Object.keys(components) as Array<keyof typeof components>;
    const present = keysC.filter((k) => components[k] !== null);
    const wSum = present.reduce((a, k) => a + C.weights[k], 0);
    const score = wSum ? Math.round(10 * 100 * present.reduce((a, k) => a + C.weights[k] * components[k]!, 0) / wSum) / 10 : 0;
    const level: NicheCompetition["level"] = score >= C.levels.high ? "ALTA" : score >= C.levels.medium ? "MEDIA" : "BAJA";
    const reasons = [
      top3Share !== null ? `El top 3 se lleva el ${pct(top3Share)} de la facturación (HHI ${hhi!.toFixed(2).replace(".", ",")})` : null,
      medianReviews !== null ? `Mediana de ${Math.round(medianReviews).toLocaleString("es-ES")} reseñas en el top ${policy.top}` : null,
      amazonRetail ? "Amazon vende en la primera página" : null,
      sponsoredShare !== null ? `${pct(sponsoredShare)} de la primera página es patrocinada` : null,
      adSellerShare !== null ? `${pct(adSellerShare)} de los vendedores del top anuncian en Meta` : null,
      avgActiveSellers !== null && avgActiveSellers > 2 ? `${avgActiveSellers.toFixed(1).replace(".", ",")} vendedores por ficha de media (revendedores en las fichas)` : null,
      medianPriceChange !== null && medianPriceChange <= -0.03 ? `El precio mediano bajó un ${pct(-medianPriceChange)} entre exports` : null,
    ].filter((x): x is string => !!x);
    const doorSellers = newKeys.filter((k) => topRevenue > 0 && (revBy.get(k) ?? 0) / topRevenue >= O.newShare).map((k) => bySeller.get(k)!.name);
    const openDoor = !last ? "Sin Xray: no se puede medir."
      : doorSellers.length ? `Puerta abierta: ${doorSellers.join(", ")} entr${doorSellers.length > 1 ? "aron" : "ó"} hace ≤ ${policy.newMonths} meses y ya ${doorSellers.length > 1 ? "tienen" : "tiene"} ≥ ${pct(O.newShare)} de la facturación.`
      : newKeys.length ? `Entran vendedores nuevos (${newKeys.map((k) => bySeller.get(k)!.name).join(", ")}) pero ninguno llega al ${pct(O.newShare)} de la facturación.`
      : `Ningún vendedor de ≤ ${policy.newMonths} meses en el top ${policy.top}: el top está consolidado.`;
    return {
      projectId: niche.projectId, name: niche.name, marketplace: niche.marketplace, snapshots: snaps.length, lastAt: last?.at ?? null,
      topRevenue: Math.round(topRevenue), sellers: revBy.size, top3Share, hhi, medianReviews, amazonRetail, sponsoredShare, adSellerShare, avgActiveSellers,
      medianPriceChange, newShare, entrants, dropped, components, missing: keysC.filter((k) => components[k] === null).map((k) => LABEL[k]),
      score, level, reasons, openDoor, products: [...niche.products].sort((a, b) => a.name.localeCompare(b.name)),
    };
  }).sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));

  // 6 · contested products: our pipeline by its niche, the scanner by its competition component (1 = easy)
  const levelOf = (score: number) => (score >= C.levels.high ? "ALTA" : score >= C.levels.medium ? "MEDIA" : "BAJA") as ContestedProduct["level"];
  const contested: ContestedProduct[] = [
    ...niches.filter((n) => n.lastAt).flatMap((n) => n.products.filter((p) => !["REJECTED", "ARCHIVED"].includes(p.stage)).map((p): ContestedProduct => ({
      source: "PIPELINE", id: p.id, name: p.name, niche: n.name, competition: n.score, level: n.level, detail: n.reasons.slice(0, 2).join(" · ") || n.openDoor, href: `/nichos/${n.projectId}`,
    }))),
    ...input.catalog.filter((c) => c.competition !== null).sort((a, b) => a.competition! - b.competition! || a.title.localeCompare(b.title)).slice(0, policy.contestedProducts).map((c): ContestedProduct => {
      const s = Math.round(1000 * (1 - c.competition!)) / 10;
      return { source: "ESCANER", id: c.id, name: c.title, niche: null, competition: s, level: levelOf(s), detail: `${c.detail} · ${c.marketplaces.length} marketplaces`, href: `/escaner/${c.id}` };
    }),
  ].sort((a, b) => b.competition - a.competition || a.name.localeCompare(b.name));

  // 7 · who invests outside Amazon's page 1
  const groupsO: Array<{ names: string[]; ads: SellerAdInput[]; shops: SellerShopInput[] }> = [];
  const groupFor = (name: string, domain: string) => {
    let g = groupsO.find((x) => x.names.some((n) => sameBrand(n, name, domain) || sameBrand(name, n)));
    if (!g) { g = { names: [], ads: [], shops: [] }; groupsO.push(g); }
    if (!g.names.includes(name)) g.names.push(name);
    return g;
  };
  for (const [name, ads] of [...outsideAds.entries()].sort((a, b) => a[0].length - b[0].length || a[0].localeCompare(b[0]))) groupFor(name, ads[0]!.domain).ads.push(...ads);
  for (const [name, shops] of [...outsideShops.entries()].sort((a, b) => a[0].length - b[0].length || a[0].localeCompare(b[0]))) groupFor(name, "").shops.push(...shops);
  const outsiders: OutsideInvestor[] = groupsO.map((g): OutsideInvestor => {
    const maxDays = g.ads.length ? Math.max(...g.ads.map((x) => x.days)) : 0;
    const creators = g.shops.reduce((a, x) => a + x.creators, 0), sales7d = g.shops.reduce((a, x) => a + x.sales7d, 0);
    const funnels = [...new Set(g.ads.map((x) => x.funnel).filter(Boolean))].sort();
    const domains = [...new Set(g.ads.map((x) => x.domain).filter(Boolean))].sort();
    return {
      name: g.names[0]!, aliases: g.names.slice(1), channels: [...(g.ads.length ? ["META" as const] : []), ...(g.shops.length ? ["TIKTOK" as const] : [])],
      ads: g.ads.length, maxDays, funnels, domains, products: g.shops.length, creators, sales7d,
      detail: [
        g.ads.length ? `${g.ads.length} anuncio(s) en Meta, el más antiguo ${maxDays} días, llevan a ${funnelText(funnels)}${domains.length ? ` (${domains.join(", ")})` : ""}` : null,
        g.shops.length ? `${g.shops.length} producto(s) en TikTok Shop con ${creators} creadores y ${sales7d.toLocaleString("es-ES")} ventas en 7 días` : null,
      ].filter(Boolean).join(" · "),
    };
  }).sort((a, b) => b.channels.length - a.channels.length || b.ads + b.creators / 10 - (a.ads + a.creators / 10) || a.name.localeCompare(b.name));

  const count = (o: SellerOutcome) => sellers.filter((s) => s.outcome === o && s.stage !== "AMAZON").length;
  return {
    policyVersion: policy.version, inputHash, generatedAt: input.now,
    sellers,
    newcomers: { working: working.map((s) => s.name), failing: newbies.filter((s) => s.outcome === "NO_FUNCIONA").map((s) => s.name), playbook },
    lessons, niches, contested, outsiders, dataNotes,
    summary: {
      sellers: sellers.length, newSellers: newbies.length, works: count("FUNCIONA"), fails: count("NO_FUNCIONA"), stable: count("ESTABLE"), noSignal: count("SIN_SEÑAL"),
      amazon: sellers.filter((s) => s.stage === "AMAZON").length, niches: niches.length, highCompetition: niches.filter((n) => n.level === "ALTA").length,
      advertisers: sellers.filter((s) => s.ads.count > 0 || s.tiktok.shops > 0).length, outsiders: outsiders.length,
      revenue: Math.round(sellers.reduce((a, s) => a + s.totals.revenue, 0)),
    },
  };
}

/** Plain-language lines for the CLI, Jarvis and the autopilot report. */
export function sellerLines(r: SellerIntelReport): string[] {
  const s = r.summary;
  return [
    `${s.sellers} vendedores en ${s.niches} nicho(s): ${s.newSellers} nuevos, ${s.works} les funciona, ${s.fails} no les funciona, ${s.stable} estables.`,
    ...(r.newcomers.working.length ? [`Nuevos que entran y venden: ${r.newcomers.working.join(", ")}.`] : []),
    ...(r.newcomers.failing.length ? [`Nuevos que no lo consiguen: ${r.newcomers.failing.join(", ")}.`] : []),
    ...r.lessons.slice(0, 3).map((l) => `${l.effect === "AYUDA" ? "Funciona" : "No funciona"} · ${l.statement} (confianza ${l.confidence.toLowerCase()})`),
    ...r.niches.map((n) => `Competencia ${n.level.toLowerCase()} (${n.score.toLocaleString("es-ES")}/100) en ${n.name}. ${n.openDoor}`),
  ];
}
