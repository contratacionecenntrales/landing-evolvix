import { piecewise } from "@evolvix/gatekeeper";
import { idf, similarity, tokens } from "../analysis/text.js";
import type { AmazonPresenceMarketplace } from "../connectors/sources.js";
import type { Finding, IntelMarket, ItemScore, PresenceListing } from "../types.js";
import { finalizeReport, round4, settle, type ScoutContext } from "./common.js";

export interface ArbitrageGap {
  listingId: string;
  asin: string;
  title: string;
  direction: "US_TO_EU" | "EU_TO_US";
  /** Strength where the product already sells (0..1). */
  sourceStrength: number;
  /** Gap per target marketplace (0..1). */
  perMarket: Record<string, number>;
  /** Target status per marketplace: not sold / sold with N offers. */
  targets: Record<string, { listed: boolean; offers: number | null; bsr: number | null; amazonRetail: boolean; listingId: string | null }>;
  best: string | null;
  bestGap: number;
  matches: { tiktok: string | null; walmart: string | null; temu: string | null; aliexpress: string | null };
}

const asinOf = (l: PresenceListing) => l.id.slice(l.marketplace.length + 1);

/**
 * Cross-Marketplace Arbitrage. For the strongest Amazon US listings of the niche: are they sold in each
 * Amazon EU marketplace, how contested, and how crowded is the niche there? And the reverse (EU winners
 * missing in the US). US strength also counts TikTok Shop US and Walmart; Temu/AliExpress give the price floor.
 *
 *   gap(mp) = strength × (1 − (0.5 · competition(mp) + 0.5 · contest(mp)))
 *   competition = curve(# listings with BSR ≤ strongBsr in the niche search of mp)
 *   contest     = 1 if Amazon Retail sells the ASIN in mp; curve(offers) if listed; 0 if not sold
 */
export async function arbitrageScout(ctx: ScoutContext) {
  const p = ctx.policy.arbitrage;
  const errors: Array<{ step: string; message: string }> = [];
  const kw = ctx.plan.keywords[0]!;
  const euTargets = p.amazonEu.filter((mp) => ctx.plan.markets.includes(mp.slice(7) as IntelMarket));
  const all = new Map<string, PresenceListing>();
  const add = (l: PresenceListing) => {
    const prev = all.get(l.id);
    all.set(l.id, prev ? { ...l, ...prev, ...Object.fromEntries(Object.entries(l).filter(([, v]) => v !== undefined)) } : l);
    return all.get(l.id)!;
  };

  ctx.log(`→ SP-API searchCatalogItems Amazon US: «${kw}»`);
  const us = await ctx.sources.amazonSearch(kw, "AMAZON_US", p.usTopN);
  us.listings.forEach(add);
  const usTop = us.listings.filter((l) => l.bsr !== undefined).sort((a, b) => a.bsr! - b.bsr!).slice(0, p.usTopN).map((l) => all.get(l.id)!);
  ctx.log(`← Amazon US: ${us.total} resultados; top ${usTop.length} por BSR con Buy Box y tarifas SP-API`);
  ctx.progress(0.2, "Amazon US");

  // Off-Amazon US signals, in parallel
  const side = await settle<PresenceListing[]>([
    { step: "Walmart", run: async () => { ctx.log(`→ Walmart search «${kw}»`); return ctx.sources.walmartSearch(kw); } },
    { step: "TikTok Shop US", run: async () => { ctx.log(`→ TikTok Shop US «${kw}»`); return ctx.sources.scraped(kw, "TIKTOK_US"); } },
    { step: "Temu", run: async () => { ctx.log(`→ Temu «${kw}»`); return ctx.sources.scraped(kw, "TEMU_US"); } },
    { step: "AliExpress", run: async () => { ctx.log(`→ AliExpress «${kw}»`); return ctx.sources.scraped(kw, "ALIEXPRESS_US"); } },
  ], errors);
  for (const s of side) { s.value.forEach(add); ctx.log(`← ${s.step}: ${s.value.length} artículos`); }
  ctx.progress(0.35, "Walmart, TikTok US, Temu, AliExpress");

  // Each EU marketplace in parallel: niche search (competition) + the US top ASINs there
  const competition: Record<string, { strong: number; value: number }> = {};
  const euSearch: Record<string, PresenceListing[]> = {};
  await settle(euTargets.map((mp) => ({
    step: `Amazon ${mp.slice(7)}`,
    run: async () => {
      const s = await ctx.sources.amazonSearch(kw, mp, 0);
      s.listings.forEach(add);
      euSearch[mp] = s.listings;
      const strong = s.listings.filter((l) => (l.bsr ?? Infinity) <= p.strongBsr).length;
      competition[mp] = { strong, value: piecewise(strong, p.curves.euCompetition) };
      for (const l of usTop) {
        const found = await ctx.sources.amazonAsin(asinOf(l), mp, true);
        if (found) add(found);
      }
      ctx.log(`← Amazon ${mp.slice(7)}: ${strong} listings fuertes en el nicho; ${usTop.filter((l) => all.has(`${mp}-${asinOf(l)}`)).length}/${usTop.length} del top US se venden allí`);
    },
  })), errors, (d, t) => ctx.progress(0.35 + 0.45 * (d / t), `${d}/${t} Amazon EU`));

  // Reverse: EU winners (first EU marketplace searched, preferring DE) missing in the US
  const sourceMp = (euTargets.includes("AMAZON_DE") ? "AMAZON_DE" : euTargets[0]) as AmazonPresenceMarketplace | undefined;
  const usAsins = new Set(us.listings.map(asinOf));
  const euWinners = sourceMp && euSearch[sourceMp]
    ? euSearch[sourceMp]!.filter((l) => (l.bsr ?? Infinity) <= p.strongBsr && !usAsins.has(asinOf(l))).sort((a, b) => a.bsr! - b.bsr!).slice(0, p.euSourceTopN)
    : [];
  const reverseUs: Record<string, PresenceListing | null> = {};
  await settle(euWinners.map((l) => ({
    step: `Amazon US ${asinOf(l)}`,
    run: async () => { reverseUs[l.id] = await ctx.sources.amazonAsin(asinOf(l), "AMAZON_US", false); if (reverseUs[l.id]) add(reverseUs[l.id]!); },
  })), errors);
  ctx.progress(0.85, "dirección EU → US");

  // Cross-source matching by title (IDF cosine over everything this scout saw)
  const listings = [...all.values()];
  const tok = new Map(listings.map((l) => [l.id, tokens(l.title, ctx.policy)]));
  const weights = idf([...tok.values()]);
  const bestMatch = (l: PresenceListing, mp: PresenceListing["marketplace"]) => {
    let best: PresenceListing | null = null;
    let bestSim = ctx.policy.match.minSimilarity;
    for (const o of listings) {
      if (o.marketplace !== mp) continue;
      const s = similarity(tok.get(l.id)!, tok.get(o.id)!, weights);
      if (s >= bestSim) { best = o; bestSim = s; }
    }
    return best;
  };

  const gaps: ArbitrageGap[] = [];
  const scores: Record<string, ItemScore> = {};
  for (const l of usTop) {
    const tiktok = bestMatch(l, "TIKTOK_US");
    const walmart = bestMatch(l, "WALMART_US");
    const components: Record<string, number> = {
      usBsr: l.bsr !== undefined ? piecewise(l.bsr, p.curves.usBsr) : 0,
      tiktokUs: tiktok?.dailySales !== undefined ? piecewise(tiktok.dailySales, p.curves.tiktokDailySales) : 0,
      walmart: walmart?.reviews !== undefined ? piecewise(walmart.reviews, p.curves.walmartReviews) : 0,
    };
    const strength = Math.max(components.usBsr!, components.tiktokUs!, components.walmart!);
    const g: ArbitrageGap = { listingId: l.id, asin: asinOf(l), title: l.title, direction: "US_TO_EU", sourceStrength: round4(strength), perMarket: {}, targets: {}, best: null, bestGap: 0,
      matches: { tiktok: tiktok?.id ?? null, walmart: walmart?.id ?? null, temu: bestMatch(l, "TEMU_US")?.id ?? null, aliexpress: bestMatch(l, "ALIEXPRESS_US")?.id ?? null } };
    for (const mp of euTargets) {
      if (!competition[mp]) continue; // that marketplace failed
      const there = all.get(`${mp}-${g.asin}`);
      const contest = there ? (there.amazonRetail ? 1 : piecewise(there.offers ?? 0, p.curves.euOffers)) : 0;
      const gap = strength * (1 - (0.5 * competition[mp]!.value + 0.5 * contest));
      g.perMarket[mp] = round4(gap);
      components[`gap_${mp}`] = round4(gap);
      g.targets[mp] = { listed: !!there, offers: there?.offers ?? null, bsr: there?.bsr ?? null, amazonRetail: !!there?.amazonRetail, listingId: there?.id ?? null };
      if (gap > g.bestGap) { g.bestGap = round4(gap); g.best = mp; }
    }
    gaps.push(g);
    scores[l.id] = { score: g.bestGap, components, notes: g.best ? [`mejor destino ${g.best.slice(7)}`] : ["sin hueco en Europa"] };
  }
  const usCompetition = piecewise(us.listings.filter((l) => (l.bsr ?? Infinity) <= p.strongBsr).length, p.curves.euCompetition);
  for (const l of euWinners) {
    if (!(l.id in reverseUs)) continue; // the US check failed
    const strength = l.bsr !== undefined ? piecewise(l.bsr, p.curves.usBsr) : 0;
    const there = reverseUs[l.id];
    const contest = there ? (there.amazonRetail ? 1 : piecewise(there.offers ?? 0, p.curves.euOffers)) : 0;
    const gap = round4(strength * (1 - (0.5 * usCompetition + 0.5 * contest)));
    gaps.push({ listingId: l.id, asin: asinOf(l), title: l.title, direction: "EU_TO_US", sourceStrength: round4(strength), perMarket: { AMAZON_US: gap },
      targets: { AMAZON_US: { listed: !!there, offers: there?.offers ?? null, bsr: there?.bsr ?? null, amazonRetail: !!there?.amazonRetail, listingId: there?.id ?? null } },
      best: gap > 0 ? "AMAZON_US" : null, bestGap: gap, matches: { tiktok: null, walmart: null, temu: bestMatch(l, "TEMU_US")?.id ?? null, aliexpress: null } });
    scores[l.id] = { score: gap, components: { euBsr: round4(strength), usCompetition: round4(usCompetition), contest: round4(contest) }, notes: [there ? "ya se vende en US" : "no se vende en Amazon US"] };
  }

  const findings: Finding[] = [...gaps].sort((a, b) => b.bestGap - a.bestGap).filter((g) => g.bestGap >= 0.4).slice(0, 6).map((g) => {
    const missing = Object.entries(g.targets).filter(([, t]) => !t.listed).map(([mp]) => mp.slice(7));
    return {
      id: `gap-${g.listingId}`, severity: "OPPORTUNITY" as const,
      title: `${g.direction === "US_TO_EU" ? "Fuerte en US, hueco en Europa" : "Fuerte en Europa, hueco en US"}: ${g.title}`,
      detail: `Fuerza en origen ${(g.sourceStrength * 100).toFixed(0)}/100; mejor destino ${g.best?.slice(7)} (hueco ${(g.bestGap * 100).toFixed(0)}/100)` +
        (missing.length ? `; no se vende en ${missing.join(", ")}` : ""),
      evidence: [g.listingId, ...Object.values(g.targets).map((t) => t.listingId).filter((x): x is string => !!x), ...Object.values(g.matches).filter((x): x is string => !!x)],
      metrics: { bestGap: g.bestGap, sourceStrength: g.sourceStrength, best: g.best },
    };
  });
  const retail = listings.filter((l) => l.amazonRetail);
  if (retail.length) findings.push({ id: "amazon-retail", severity: "RISK", title: "Amazon Retail vende en el nicho",
    detail: retail.map((l) => `${l.marketplace.slice(7)}: ${l.title}`).join(" · "), evidence: retail.map((l) => l.id), metrics: {} });
  ctx.progress(0.95, "informe listo");
  ctx.log(`✓ ${gaps.length} productos cruzados, ${findings.filter((f) => f.severity === "OPPORTUNITY").length} huecos de arbitraje`);

  return finalizeReport(ctx, {
    kind: "ARBITRAGE", sources: listings.map((l) => l.source), items: listings.sort((a, b) => a.id.localeCompare(b.id)), scores, findings, errors,
    markets: ["US", ...euTargets.map((m) => m.slice(7))],
    stats: { fetched: listings.length, kept: listings.length, dropped: {} },
    extra: { gaps, competition, usTotal: us.total, usCompetition: round4(usCompetition) },
  });
}
