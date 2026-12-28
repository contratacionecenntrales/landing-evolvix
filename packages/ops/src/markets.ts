/**
 * Mercados · workspaces by country, switched from the menu with one click (like an agency switcher).
 * Pure: which marketplaces belong to each market, which markets a user may open and which one is in force.
 * A market only filters what you see; it never changes an evaluation, a decision or the Gatekeeper policy.
 */
export const MARKETS_POLICY = {
  version: "evolvix-markets-2026.12",
  /** Key of the all-markets view; only users without a country restriction can open it. */
  global: "GLOBAL",
  /**
   * Markets the company focuses on (CEO, 2026-12-21: «céntrate en USA y Portugal, que va a ser un nuevo mercado»): they come
   * first in the switcher and in /mercados, marked «Foco». The rest stay available, under «Otros mercados».
   */
  focus: ["US", "PT"] as readonly string[],
} as const;

export type MarketKey = "GLOBAL" | "US" | "PT" | "UK" | "EU" | "ES" | "DE" | "FR" | "IT";

export interface MarketSpace {
  key: MarketKey;
  name: string;
  /** Two-letter code shown in the switcher (no emoji flags: Windows shows them as letters anyway). */
  code: string;
  currency: "USD" | "GBP" | "EUR" | "—";
  /** Customs territory: stock imported into it can be sold on every marketplace of the same territory. */
  customs: "US" | "UK" | "EU" | "—";
  marketplaces: readonly string[];
  /** Colours of the badge (flag-like stripes), from the national colours. */
  stripes: readonly string[];
}

const ALL = [
  "AMAZON_US", "WALMART_US", "TIKTOK_US",
  "AMAZON_UK", "TIKTOK_UK",
  "AMAZON_DE", "TIKTOK_DE", "AMAZON_FR", "TIKTOK_FR", "AMAZON_IT", "TIKTOK_IT", "AMAZON_ES", "TIKTOK_ES", "AMAZON_PT",
] as const;

export const MARKET_SPACES: readonly MarketSpace[] = [
  { key: "GLOBAL", name: "Todos los mercados", code: "GL", currency: "—", customs: "—", marketplaces: ALL, stripes: ["#0b1220", "#0d9488"] },
  { key: "US", name: "Estados Unidos", code: "US", currency: "USD", customs: "US", marketplaces: ["AMAZON_US", "WALMART_US", "TIKTOK_US"], stripes: ["#b22234", "#ffffff", "#3c3b6e"] },
  // Portugal has no Amazon store of its own: Portuguese buyers order on amazon.es (AMAZON_PT = Amazon.es fees, Portuguese VAT).
  // TikTok Shop does not sell in Portugal yet. Same customs as the rest of the EU: stock imported into Spain serves it.
  { key: "PT", name: "Portugal", code: "PT", currency: "EUR", customs: "EU", marketplaces: ["AMAZON_PT"], stripes: ["#046a38", "#da291c"] },
  { key: "UK", name: "Reino Unido", code: "UK", currency: "GBP", customs: "UK", marketplaces: ["AMAZON_UK", "TIKTOK_UK"], stripes: ["#012169", "#ffffff", "#c8102e"] },
  { key: "EU", name: "Unión Europea", code: "EU", currency: "EUR", customs: "EU", marketplaces: ["AMAZON_DE", "TIKTOK_DE", "AMAZON_FR", "TIKTOK_FR", "AMAZON_IT", "TIKTOK_IT", "AMAZON_ES", "TIKTOK_ES", "AMAZON_PT"], stripes: ["#003399", "#ffcc00"] },
  { key: "ES", name: "España", code: "ES", currency: "EUR", customs: "EU", marketplaces: ["AMAZON_ES", "TIKTOK_ES"], stripes: ["#aa151b", "#f1bf00", "#aa151b"] },
  { key: "DE", name: "Alemania", code: "DE", currency: "EUR", customs: "EU", marketplaces: ["AMAZON_DE", "TIKTOK_DE"], stripes: ["#000000", "#dd0000", "#ffce00"] },
  { key: "FR", name: "Francia", code: "FR", currency: "EUR", customs: "EU", marketplaces: ["AMAZON_FR", "TIKTOK_FR"], stripes: ["#002395", "#ffffff", "#ed2939"] },
  { key: "IT", name: "Italia", code: "IT", currency: "EUR", customs: "EU", marketplaces: ["AMAZON_IT", "TIKTOK_IT"], stripes: ["#009246", "#ffffff", "#ce2b37"] },
];

/** Countries a user can be restricted to (GLOBAL is not a restriction: an empty list means every market). */
export const ASSIGNABLE_MARKETS: readonly MarketKey[] = MARKET_SPACES.filter((m) => m.key !== "GLOBAL").map((m) => m.key);

export function marketSpace(key: string | null | undefined): MarketSpace | null {
  return MARKET_SPACES.find((m) => m.key === key) ?? null;
}

/** Keep only known, assignable keys, without repeats, in the policy order. */
export function normalizeMarkets(keys: readonly string[] | null | undefined): MarketKey[] {
  const set = new Set(keys ?? []);
  return ASSIGNABLE_MARKETS.filter((k) => set.has(k));
}

/**
 * Markets a user may open. The owner and anyone without a restriction see every market and the global view; a restricted
 * user sees only their countries (and the EU group only if it was granted explicitly).
 */
export function allowedMarkets(user: { role: string; markets?: readonly string[] | null }): MarketSpace[] {
  const own = normalizeMarkets(user.markets);
  if (user.role === "OWNER" || own.length === 0) return [...MARKET_SPACES];
  return MARKET_SPACES.filter((m) => own.includes(m.key));
}

/** The market in force: the chosen one if allowed, otherwise the first allowed (global for unrestricted users). */
export function resolveMarket(chosen: string | null | undefined, allowed: readonly MarketSpace[]): MarketSpace {
  if (!allowed.length) throw new Error("Sin mercados permitidos");
  return allowed.find((m) => m.key === chosen) ?? allowed[0]!;
}

/** Does a marketplace belong to the market? (the global view contains all of them) */
export function inMarket(space: MarketSpace, marketplace: string | null | undefined): boolean {
  return space.key === "GLOBAL" || (!!marketplace && space.marketplaces.includes(marketplace));
}

/** A product belongs to a market if its main marketplace or any of its listings is there. */
export function productInMarket(space: MarketSpace, p: { primaryMarketplace: string; listings?: readonly { marketplace: string }[] }): boolean {
  return inMarket(space, p.primaryMarketplace) || (p.listings ?? []).some((l) => inMarket(space, l.marketplace));
}

/** Marketplaces to filter a query by; null = no filter (global view). */
export function marketFilter(space: MarketSpace): string[] | null {
  return space.key === "GLOBAL" ? null : [...space.marketplaces];
}

export interface MarketFacts {
  niches: { marketplace: string }[];
  products: { primaryMarketplace: string; stage: string; listings?: { marketplace: string }[]; verdict?: string | null; score?: number | null }[];
  alerts: { marketplace: string | null; productMarketplace: string; severity: string }[];
  launches: { marketplace: string }[];
}

export interface MarketCard {
  key: MarketKey; name: string; code: string; currency: string; marketplaces: readonly string[]; stripes: readonly string[];
  niches: number; products: number; pass: number; review: number; approved: number; launched: number;
  alerts: number; critical: number; best: number | null;
  /** Short state line for the card. */
  state: string;
}

const ACTIVE_LAUNCH = new Set(["LAUNCHED"]);
const APPROVED = new Set(["APPROVED", "SOURCING", "COMPLIANCE", "LISTING", "LAUNCHED"]);

/** One card per market the user may open, counted from the facts (exact counts, no estimates). */
export function marketCards(spaces: readonly MarketSpace[], f: MarketFacts): MarketCard[] {
  return spaces.map((s) => {
    const products = f.products.filter((p) => productInMarket(s, p));
    const alerts = f.alerts.filter((a) => inMarket(s, a.marketplace ?? a.productMarketplace));
    const scores = products.map((p) => p.score).filter((x): x is number => typeof x === "number");
    const card: MarketCard = {
      key: s.key, name: s.name, code: s.code, currency: s.currency, marketplaces: s.marketplaces, stripes: s.stripes,
      niches: f.niches.filter((n) => inMarket(s, n.marketplace)).length,
      products: products.length,
      pass: products.filter((p) => p.verdict === "PASS").length,
      review: products.filter((p) => p.verdict === "REVIEW").length,
      approved: products.filter((p) => APPROVED.has(p.stage)).length,
      launched: Math.max(products.filter((p) => ACTIVE_LAUNCH.has(p.stage)).length, f.launches.filter((l) => inMarket(s, l.marketplace)).length),
      alerts: alerts.length,
      critical: alerts.filter((a) => a.severity === "CRITICAL").length,
      best: scores.length ? Math.max(...scores) : null,
      state: "",
    };
    card.state = card.niches === 0 && card.products === 0 ? "Sin actividad: abre un nicho o lanza una misión de los scouts"
      : card.launched ? `${card.launched} lanzado(s)`
      : card.pass ? `${card.pass} con PASS`
      : card.products ? "En investigación" : "Nichos sin evaluar";
    return card;
  });
}

/**
 * Where the Director sells the first investment in each market: its Amazon marketplaces in preference order. The global
 * view keeps the CEO's decision (the Director policy: Amazon US). The EU group sells where most candidates are evaluated.
 */
export const MARKET_TARGETS: Readonly<Record<Exclude<MarketKey, "GLOBAL">, readonly string[]>> = {
  US: ["AMAZON_US"], PT: ["AMAZON_PT"], UK: ["AMAZON_UK"],
  EU: ["AMAZON_DE", "AMAZON_FR", "AMAZON_IT", "AMAZON_ES", "AMAZON_PT"],
  ES: ["AMAZON_ES"], DE: ["AMAZON_DE"], FR: ["AMAZON_FR"], IT: ["AMAZON_IT"],
};

/**
 * The marketplace the Director plans on in a market: null in the global view (the policy decides), otherwise the market's
 * Amazon marketplace with the most candidates evaluated there (ties: preference order). `evaluated` = the marketplaces
 * each candidate is evaluated in.
 */
export function marketTarget(space: MarketSpace, evaluated: readonly (readonly string[])[]): string | null {
  if (space.key === "GLOBAL") return null;
  const options = MARKET_TARGETS[space.key];
  let best = options[0]!;
  let bestN = -1;
  for (const mp of options) {
    const n = evaluated.filter((e) => e.includes(mp)).length;
    if (n > bestN) { best = mp; bestN = n; }
  }
  return best;
}

/** Is the market one of the company's focus markets? */
export function isFocusMarket(key: string): boolean {
  return MARKETS_POLICY.focus.includes(key);
}

/** Focus markets first (policy order), then the rest in their usual order; the global view stays on top. */
export function sortByFocus<T extends { key: string }>(spaces: readonly T[]): T[] {
  const rank = (k: string) => (k === "GLOBAL" ? -1 : isFocusMarket(k) ? MARKETS_POLICY.focus.indexOf(k) : 100);
  return spaces.map((s, i) => ({ s, i })).sort((a, b) => rank(a.s.key) - rank(b.s.key) || a.i - b.i).map((x) => x.s);
}

/** Human name of a marketplace for plan texts ("Amazon Alemania"). */
export function marketplaceLabel(mp: string): string {
  if (mp === "AMAZON_PT") return "Amazon.es (Portugal)";
  const [channel, cc] = mp.split("_");
  const country: Record<string, string> = { US: "EE. UU.", UK: "Reino Unido", DE: "Alemania", FR: "Francia", IT: "Italia", ES: "España" };
  const ch: Record<string, string> = { AMAZON: "Amazon", TIKTOK: "TikTok Shop", WALMART: "Walmart" };
  return `${ch[channel ?? ""] ?? channel} ${country[cc ?? ""] ?? cc}`;
}
