/**
 * Mejora 5 · Competitor watch (policy `evolvix-competitors-2026.12`).
 *
 * Each Xray upload of a niche is a dated snapshot of its first page (Helium 10 keeps the old ones as superseded imports, so the
 * history is already there). Two consecutive snapshots of the top competitors by revenue (organic) give:
 * - the series of price, BSR, reviews and monthly sales per ASIN (shown in the lab);
 * - event alerts for every active product of the niche:
 *   · COMPETITOR_NEW_ENTRANT: an ASIN enters the top with a meaningful share of the top's revenue (not seen before: new; seen lower: climber);
 *   · COMPETITOR_PRICE_DROP: a top competitor cuts its price (price war risk for our margin);
 *   · COMPETITOR_REVIEW_SURGE: a top competitor gains many reviews (review velocity, harder to catch up);
 *   · COMPETITOR_BSR_JUMP: a top competitor's BSR improves sharply (demand moving to it).
 * Pure: snapshots, products and policy in; series and alerts out.
 */
import type { MarketplaceId } from "@evolvix/gatekeeper";
import type { DetectedAlert } from "./alerts.js";

export const COMPETITOR_POLICY = {
  version: "evolvix-competitors-2026.12",
  top: 10,
  /** New entrant: share of the top's monthly revenue from which it matters (WARNING from `warnShare`). */
  entrantMinShare: 0.05,
  entrantWarnShare: 0.1,
  priceDrop: 0.1,
  reviewSurge: { growth: 0.3, minAdded: 100 },
  bsrJump: 0.5,
} as const;
export type CompetitorPolicy = { version: string; top: number; entrantMinShare: number; entrantWarnShare: number; priceDrop: number; reviewSurge: { growth: number; minAdded: number }; bsrJump: number };

export const COMPETITOR_ALERT_KINDS = ["COMPETITOR_NEW_ENTRANT", "COMPETITOR_PRICE_DROP", "COMPETITOR_REVIEW_SURGE", "COMPETITOR_BSR_JUMP"] as const;

export interface CompetitorRow {
  asin: string; title: string | null; brand: string | null; price: number | null; bsr: number | null;
  reviews: number | null; monthlySales: number | null; monthlyRevenue: number | null; sponsored: boolean;
}
export interface CompetitorSnapshot { importId: string; at: string; rows: CompetitorRow[] }
export interface CompetitorPoint { at: string; price: number | null; bsr: number | null; reviews: number | null; monthlySales: number | null; rank: number | null }
export interface CompetitorSeries { asin: string; title: string | null; brand: string | null; inTop: boolean; points: CompetitorPoint[] }

const pct = (x: number) => `${Math.round(x * 100)} %`;

/** The top N organic rows by monthly revenue, ranked 1..N. */
export function topCompetitors(rows: CompetitorRow[], n: number): Array<CompetitorRow & { rank: number }> {
  return rows.filter((r) => !r.sponsored && r.asin)
    .sort((a, b) => (b.monthlyRevenue ?? 0) - (a.monthlyRevenue ?? 0) || a.asin.localeCompare(b.asin))
    .slice(0, n).map((r, i) => ({ ...r, rank: i + 1 }));
}

/** Series per ASIN across the snapshots (oldest first); ASINs of the latest top first. */
export function competitorSeries(snapshots: CompetitorSnapshot[], policy: CompetitorPolicy = COMPETITOR_POLICY): CompetitorSeries[] {
  const ordered = [...snapshots].sort((a, b) => a.at.localeCompare(b.at) || a.importId.localeCompare(b.importId));
  const last = ordered.at(-1);
  const lastTop = last ? topCompetitors(last.rows, policy.top) : [];
  const asins = new Set(lastTop.map((r) => r.asin));
  for (const s of ordered) for (const r of topCompetitors(s.rows, policy.top)) asins.add(r.asin);
  return [...asins].map((asin) => {
    const points = ordered.map((s): CompetitorPoint | null => {
      const ranked = topCompetitors(s.rows, policy.top).find((r) => r.asin === asin);
      const row = s.rows.find((r) => r.asin === asin);
      return row ? { at: s.at, price: row.price, bsr: row.bsr, reviews: row.reviews, monthlySales: row.monthlySales, rank: ranked?.rank ?? null } : null;
    }).filter((p): p is CompetitorPoint => p !== null);
    const meta = [...ordered].reverse().flatMap((s) => s.rows.filter((r) => r.asin === asin))[0];
    return { asin, title: meta?.title ?? null, brand: meta?.brand ?? null, inTop: lastTop.some((r) => r.asin === asin), points };
  }).sort((a, b) => Number(b.inTop) - Number(a.inTop) || (lastTop.find((r) => r.asin === a.asin)?.rank ?? 99) - (lastTop.find((r) => r.asin === b.asin)?.rank ?? 99) || a.asin.localeCompare(b.asin));
}

export function competitorAlerts(
  prev: CompetitorSnapshot | null, curr: CompetitorSnapshot,
  ctx: { nicheName: string; marketplace: MarketplaceId | null; productIds: readonly string[] },
  policy: CompetitorPolicy = COMPETITOR_POLICY,
): DetectedAlert[] {
  if (!prev) return [];
  const before = new Map(prev.rows.map((r) => [r.asin, r]));
  const prevTop = new Set(topCompetitors(prev.rows, policy.top).map((r) => r.asin));
  const top = topCompetitors(curr.rows, policy.top);
  const topRevenue = top.reduce((s, r) => s + (r.monthlyRevenue ?? 0), 0);
  const findings: Array<Omit<DetectedAlert, "productId" | "key"> & { keyPart: string }> = [];
  const name = (r: CompetitorRow) => `${r.brand ? `${r.brand} · ` : ""}${r.title ?? r.asin} (${r.asin})`;
  const window = { previousImportId: prev.importId, currentImportId: curr.importId, from: prev.at, to: curr.at };

  for (const r of top) {
    const p = before.get(r.asin);
    const base = { listingId: null, marketplace: ctx.marketplace, stateful: false };
    if (!prevTop.has(r.asin)) {
      const share = topRevenue > 0 ? (r.monthlyRevenue ?? 0) / topRevenue : 0;
      if (share >= policy.entrantMinShare) {
        findings.push({
          ...base, kind: "COMPETITOR_NEW_ENTRANT", severity: share >= policy.entrantWarnShare ? "WARNING" : "INFO", keyPart: `ENTRANT:${r.asin}:${curr.importId}`,
          title: `${p ? "Sube al top" : "Nuevo competidor"} en ${ctx.nicheName}: ${name(r)}`,
          body: `Puesto ${r.rank} del top ${policy.top} con ${pct(share)} de sus ingresos (${r.monthlySales ?? "—"} uds/mes, ${r.reviews ?? "—"} reseñas)${p ? "; antes estaba fuera del top" : "; no aparecía en el Xray anterior"}.`,
          data: { ...window, asin: r.asin, rank: r.rank, share, climber: Boolean(p) },
        });
      }
      continue;
    }
    if (!p) continue;
    if (p.price && r.price && (p.price - r.price) / p.price >= policy.priceDrop) {
      const drop = (p.price - r.price) / p.price;
      findings.push({
        ...base, kind: "COMPETITOR_PRICE_DROP", severity: "WARNING", keyPart: `PRICE:${r.asin}:${curr.importId}`,
        title: `${name(r)} baja el precio un ${pct(drop)} en ${ctx.nicheName}`,
        body: `De ${p.price.toFixed(2)} a ${r.price.toFixed(2)} (puesto ${r.rank}). Riesgo de guerra de precios: revisa el colchón de precio en el análisis bajo estrés.`,
        data: { ...window, asin: r.asin, from: p.price, to: r.price, drop },
      });
    }
    if (p.reviews !== null && r.reviews !== null && p.reviews >= 0) {
      const added = r.reviews - p.reviews;
      if (added >= policy.reviewSurge.minAdded && (p.reviews === 0 || added / p.reviews >= policy.reviewSurge.growth)) {
        findings.push({
          ...base, kind: "COMPETITOR_REVIEW_SURGE", severity: "INFO", keyPart: `REVIEWS:${r.asin}:${curr.importId}`,
          title: `${name(r)} gana ${added} reseñas en ${ctx.nicheName}`,
          body: `De ${p.reviews} a ${r.reviews} (+${p.reviews ? pct(added / p.reviews) : "∞"}): más barrera de entrada (M02).`,
          data: { ...window, asin: r.asin, from: p.reviews, to: r.reviews },
        });
      }
    }
    if (p.bsr && r.bsr && (p.bsr - r.bsr) / p.bsr >= policy.bsrJump) {
      findings.push({
        ...base, kind: "COMPETITOR_BSR_JUMP", severity: "INFO", keyPart: `BSR:${r.asin}:${curr.importId}`,
        title: `${name(r)} mejora su BSR un ${pct((p.bsr - r.bsr) / p.bsr)} en ${ctx.nicheName}`,
        body: `BSR de ${p.bsr} a ${r.bsr}: la demanda se está yendo a este competidor.`,
        data: { ...window, asin: r.asin, from: p.bsr, to: r.bsr },
      });
    }
  }
  return ctx.productIds.flatMap((productId) => findings.map(({ keyPart, ...f }) => ({ ...f, productId, key: `COMPETITOR:${keyPart}:${productId}` })));
}
