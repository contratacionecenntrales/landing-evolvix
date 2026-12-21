/**
 * Mission control · sales and money (pure). Every figure is a real sales reading (Amazon Sales API, TikTok settlements,
 * Amazon Ads, FBA inventory) or the Director's plan as it was saved: nothing is estimated here. Amounts are never added
 * across currencies: each currency has its own totals.
 *
 * Readings are cumulative since the launch, so what was sold between two readings is their difference: that is the
 * movement the screen shows.
 */

export const MONEY_POLICY = {
  version: "evolvix-money-2026.12",
  /** Readings per launch kept for the series. */
  series: 30,
} as const;
export type MoneyPolicy = typeof MONEY_POLICY;

export interface MoneyReadingFact {
  readAt: string;
  status: string; // READY · INCOMPLETE · FAILED
  observedDays: number;
  units: number | null;
  orders: number | null;
  grossRevenue: number | null;
  /** Unit economics at the real price (per unit, before advertising). */
  netProfitPerUnit: number | null;
  netMargin: number | null;
  landedCost: number | null;
  ads: { spend: number | null; days: number; coversLaunch: boolean; tacos: number | null; acos: number | null } | null;
  stock: { available: number; inbound: number; coverageDays: number | null; stockoutOn: string | null; status: string; reorderCash: number | null } | null;
  problems: string[];
}

export interface MoneyFacts {
  now: string;
  launches: Array<{
    trackingId: string; productId: string; name: string; marketplace: string; currency: string; launchedAt: string;
    /** Oldest → newest. */
    readings: MoneyReadingFact[];
  }>;
  /** The Director's latest global plan (EUR). */
  plan: {
    name: string; status: string; at: string;
    productEur: number; ppcEur: number; extrasEur: number; totalEur: number;
    profitBaseEur: number | null; profitConservativeEur: number | null; peakCashEur: number | null; paybackDate: string | null;
    curve: Array<{ day: number; cumulativeEur: number }>;
  } | null;
  lastReadAt: string | null;
  everyMinutes: number;
}

export type LaunchState = "EN_VENTA" | "SIN_VENTAS" | "INCOMPLETA" | "FALLO" | "SIN_LECTURA";

export interface MoneyLaunch {
  trackingId: string; productId: string; name: string; marketplace: string; currency: string; launchedAt: string;
  state: LaunchState;
  readAt: string | null;
  days: number;
  units: number | null; orders: number | null; revenue: number | null; avgPrice: number | null;
  perDay: number | null;
  netMargin: number | null;
  profitBeforeAds: number | null;
  ads: MoneyReadingFact["ads"];
  /** Profit after the Amazon/TikTok ads spend, only when the ads window covers the whole launch. */
  profitAfterAds: number | null;
  /** What was sold between the last two readings. */
  since: { from: string; hours: number; units: number; revenue: number } | null;
  /** Cumulative revenue of each reading (oldest → newest) and the sales of each interval. */
  series: number[];
  steps: number[];
  stock: (NonNullable<MoneyReadingFact["stock"]> & { valueAtCost: number | null }) | null;
  problem: string | null;
}

export interface MoneyTotals {
  currency: string; launches: number; selling: number;
  units: number; orders: number; revenue: number;
  profitBeforeAds: number; adSpend: number;
  /** Null when some launch's ads window does not cover it (the sum would be optimistic). */
  profitAfterAds: number | null;
  sinceRevenue: number; sinceUnits: number;
  stockUnits: number; stockValue: number; reorderCash: number;
}

export interface MoneyBoard {
  policyVersion: string;
  launches: MoneyLaunch[];
  totals: MoneyTotals[];
  plan: MoneyFacts["plan"];
  lastReadAt: string | null;
  nextReadAt: string | null;
  everyMinutes: number;
  notes: string[];
}

const ms = (iso: string) => new Date(iso).getTime();

function launchOf(l: MoneyFacts["launches"][number], policy: MoneyPolicy): MoneyLaunch {
  const all = l.readings;
  const last = all.at(-1) ?? null;
  const ready = all.filter((r) => r.status === "READY" && r.units !== null && r.grossRevenue !== null);
  const cur = ready.at(-1) ?? null;
  // the reading before the current one at an earlier instant (two readings in the same run count once)
  const prev = cur ? [...ready].reverse().find((r) => ms(r.readAt) < ms(cur.readAt)) ?? null : null;
  const kept = ready.slice(-policy.series);
  const series = kept.map((r) => r.grossRevenue!);
  const steps = kept.map((r, i) => (i === 0 ? 0 : Math.max(0, r.grossRevenue! - kept[i - 1]!.grossRevenue!)));
  const profitBeforeAds = cur && cur.netProfitPerUnit !== null ? cur.netProfitPerUnit * cur.units! : null;
  const spend = cur?.ads?.spend ?? null;
  const state: LaunchState = !last ? "SIN_LECTURA" : last.status === "FAILED" ? "FALLO" : !cur ? "INCOMPLETA" : (cur.units ?? 0) > 0 ? "EN_VENTA" : "SIN_VENTAS";
  return {
    trackingId: l.trackingId, productId: l.productId, name: l.name, marketplace: l.marketplace, currency: l.currency, launchedAt: l.launchedAt,
    state, readAt: cur?.readAt ?? last?.readAt ?? null, days: cur?.observedDays ?? 0,
    units: cur?.units ?? null, orders: cur?.orders ?? null, revenue: cur?.grossRevenue ?? null,
    avgPrice: cur && cur.units ? cur.grossRevenue! / cur.units : null,
    perDay: cur && cur.observedDays > 0 ? cur.units! / cur.observedDays : null,
    netMargin: cur?.netMargin ?? null,
    profitBeforeAds,
    ads: cur?.ads ?? null,
    profitAfterAds: profitBeforeAds !== null && spend !== null && cur?.ads?.coversLaunch ? profitBeforeAds - spend : null,
    since: cur && prev ? {
      from: prev.readAt, hours: (ms(cur.readAt) - ms(prev.readAt)) / 3_600_000,
      units: Math.max(0, cur.units! - prev.units!), revenue: Math.max(0, cur.grossRevenue! - prev.grossRevenue!),
    } : null,
    series, steps,
    stock: cur?.stock ? { ...cur.stock, valueAtCost: cur.landedCost !== null ? cur.stock.available * cur.landedCost : null } : null,
    problem: last && last.status !== "READY" ? (last.problems[0] ?? null) : null,
  };
}

export function moneyBoard(f: MoneyFacts, policy: MoneyPolicy = MONEY_POLICY): MoneyBoard {
  const launches = f.launches.map((l) => launchOf(l, policy))
    .sort((a, b) => (b.revenue ?? -1) - (a.revenue ?? -1) || a.name.localeCompare(b.name) || a.marketplace.localeCompare(b.marketplace));
  const byCur = new Map<string, MoneyTotals>();
  for (const l of launches) {
    const t = byCur.get(l.currency) ?? {
      currency: l.currency, launches: 0, selling: 0, units: 0, orders: 0, revenue: 0, profitBeforeAds: 0, adSpend: 0, profitAfterAds: 0,
      sinceRevenue: 0, sinceUnits: 0, stockUnits: 0, stockValue: 0, reorderCash: 0,
    };
    t.launches++;
    if (l.state === "EN_VENTA") t.selling++;
    t.units += l.units ?? 0; t.orders += l.orders ?? 0; t.revenue += l.revenue ?? 0;
    t.profitBeforeAds += l.profitBeforeAds ?? 0;
    t.adSpend += l.ads?.spend ?? 0;
    if (t.profitAfterAds !== null) {
      // a launch with sales but no complete ads picture makes the after-ads total unknown
      if (l.profitAfterAds !== null) t.profitAfterAds += l.profitAfterAds;
      else if ((l.units ?? 0) > 0) t.profitAfterAds = null;
    }
    t.sinceRevenue += l.since?.revenue ?? 0; t.sinceUnits += l.since?.units ?? 0;
    t.stockUnits += l.stock?.available ?? 0; t.stockValue += l.stock?.valueAtCost ?? 0; t.reorderCash += l.stock?.reorderCash ?? 0;
    byCur.set(l.currency, t);
  }
  const totals = [...byCur.values()].sort((a, b) => b.revenue - a.revenue || a.currency.localeCompare(b.currency));
  const notes: string[] = [];
  if (!launches.length) notes.push("Aún no hay lanzamientos en seguimiento: las ventas aparecen aquí cuando se sigue uno en Aprendizaje.");
  if (launches.some((l) => l.marketplace.startsWith("TIKTOK"))) notes.push("TikTok Shop cuenta pedidos liquidados: los más recientes llegan unos días después.");
  if (launches.some((l) => l.ads && !l.ads.coversLaunch)) notes.push("Donde la publicidad no cubre todo el lanzamiento, el beneficio tras publicidad no se calcula.");
  if (totals.length > 1) notes.push("Cada divisa se suma por separado: no se mezclan dólares, euros ni libras.");
  const nextReadAt = f.lastReadAt ? new Date(ms(f.lastReadAt) + f.everyMinutes * 60_000).toISOString() : null;
  return {
    policyVersion: policy.version, launches, totals,
    plan: f.plan,
    lastReadAt: f.lastReadAt, nextReadAt, everyMinutes: f.everyMinutes, notes,
  };
}
