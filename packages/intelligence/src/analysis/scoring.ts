import { piecewise } from "@evolvix/gatekeeper";
import { INTEL_POLICY, type IntelPolicy } from "../policy.js";
import type { FactoryOffer, ItemScore, MetaAd, TikTokProduct } from "../types.js";
import { classifyHook } from "./text.js";

const DAY = 86_400_000;
const round4 = (x: number) => Math.round(x * 1e4) / 1e4;

/** Week-over-week sales growth; a product with no prior week but sales now is capped at the curve top. */
export function growth7d(p: Pick<TikTokProduct, "sales7d" | "salesPrev7d">): number {
  if (p.salesPrev7d > 0) return p.sales7d / p.salesPrev7d - 1;
  return p.sales7d > 0 ? 1.5 : 0;
}

/**
 * TikTok viral score = Σ weight × sub-score (piecewise curves):
 * daily sales (7-day average), week-over-week growth, creators promoting it, affiliate commission
 * (15-25 % sweet spot) and engagement. Missing commission/engagement score 0 and are noted.
 */
export function scoreTikTok(p: TikTokProduct, policy: IntelPolicy = INTEL_POLICY): ItemScore {
  const c = policy.tiktok.curves;
  const w = policy.tiktok.weights;
  const notes: string[] = [];
  const g = growth7d(p);
  const components = {
    dailySales: piecewise(p.sales7d / 7, c.dailySales),
    growth: piecewise(g, c.growth7d),
    creators: piecewise(p.creators, c.creators),
    commission: p.commissionRate === null ? 0 : piecewise(p.commissionRate, c.commission),
    engagement: p.engagementRate === null ? 0 : piecewise(p.engagementRate, c.engagement),
  };
  if (p.commissionRate === null) notes.push("sin dato de comisión de afiliado");
  if (p.engagementRate === null) notes.push("sin dato de engagement");
  const score = w.dailySales * components.dailySales + w.growth * components.growth + w.creators * components.creators
    + w.commission * components.commission + w.engagement * components.engagement;
  return { score: round4(score), components, notes };
}

/** Hook types across a product's top videos (first 3 s text + caption). */
export function hookBreakdown(videos: TikTokProduct["topVideos"], policy: IntelPolicy = INTEL_POLICY): Record<string, number> {
  const out: Record<string, number> = {};
  for (const v of videos) for (const h of classifyHook(`${v.hookText} ${v.caption}`, policy)) out[h] = (out[h] ?? 0) + 1;
  return out;
}

/** Days the ad has been running (until it stopped, or until `now` if still active). */
export function daysActive(ad: Pick<MetaAd, "startDate" | "stopDate">, now: Date): number {
  const end = ad.stopDate ? Date.parse(ad.stopDate) : now.getTime();
  return Math.max(0, Math.floor((end - Date.parse(ad.startDate)) / DAY));
}

/**
 * Ad score: longevity is the profitability signal (nobody keeps paying for a losing ad), plus how
 * many variants the advertiser runs for the same product (scaling) and in how many countries.
 */
export function scoreAd(ad: MetaAd, group: { variants: number; countries: number }, now: Date, policy: IntelPolicy = INTEL_POLICY): ItemScore {
  const c = policy.meta.curves;
  const w = policy.meta.weights;
  const days = daysActive(ad, now);
  const components = { days: piecewise(days, c.daysActive), variants: piecewise(group.variants, c.variants), countries: piecewise(group.countries, c.countries) };
  const notes = ad.stopDate ? [`detenido tras ${days} días`] : [];
  return { score: round4(w.days * components.days + w.variants * components.variants + w.countries * components.countries), components, notes };
}

/** Unit price at a quantity (the tier whose minimum ≤ qty), converted to USD for 1688 (CNY). */
export function unitCostUsd(o: FactoryOffer, qty: number = o.moq, policy: IntelPolicy = INTEL_POLICY): number {
  const tiers = [...o.priceTiers].sort((a, b) => a.minQty - b.minQty);
  const tier = [...tiers].reverse().find((t) => t.minQty <= qty) ?? tiers[0];
  if (!tier) return Number.NaN;
  return o.currency === "CNY" ? tier.price / policy.factory.cnyPerUsd : tier.price;
}

/**
 * Factory score: low MOQ, short production, supplier track record, rating, customisation
 * (OEM/private label 0.7 + ODM 0.3) and trust (verified 0.5 + Trade Assurance 0.5).
 */
export function scoreFactory(o: FactoryOffer, policy: IntelPolicy = INTEL_POLICY): ItemScore {
  const c = policy.factory.curves;
  const w = policy.factory.weights;
  const notes: string[] = [];
  const components = {
    moq: piecewise(o.moq, c.moq),
    production: o.productionDays === null ? 0 : piecewise(o.productionDays, c.productionDays),
    years: piecewise(o.supplierYears, c.supplierYears),
    rating: o.rating === null ? 0 : piecewise(o.rating, c.rating),
    customisation: (o.oem || o.privateLabel ? 0.7 : 0) + (o.odm ? 0.3 : 0),
    trust: (o.verified ? 0.5 : 0) + (o.tradeAssurance ? 0.5 : 0),
  };
  if (o.productionDays === null) notes.push("sin plazo de producción");
  if (o.rating === null) notes.push("sin valoración");
  if (o.incoterm === "EXW") notes.push("precio EXW: falta el transporte hasta el puerto");
  const score = w.moq * components.moq + w.production * components.production + w.years * components.years
    + w.rating * components.rating + w.customisation * components.customisation + w.trust * components.trust;
  return { score: round4(score), components, notes };
}
