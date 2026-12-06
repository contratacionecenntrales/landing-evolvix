import { daysActive, scoreAd } from "../analysis/scoring.js";
import { classifyAngles, classifyFunnel, detectOffers, domainOf } from "../analysis/text.js";
import type { Finding, ItemScore, MetaAd } from "../types.js";
import { finalizeReport, settle, SkipScout, type ScoutContext } from "./common.js";

export interface AdInsight { days: number; winner: boolean; angles: string[]; offers: string[]; funnel: string; domain: string; variants: number; countries: string[] }

/**
 * Meta Ads Library Spy. EU through the official Graph API (`ads_archive`, `ad_type=ALL`); US/UK through
 * the Ad Library scraper (the API only returns political ads outside the EU). Longevity = profitability.
 */
export async function metaScout(ctx: ScoutContext) {
  const p = ctx.policy.meta;
  const euWanted = p.graphCountries.filter((c) => ctx.plan.markets.includes(c as never));
  const scraperWanted = p.scraperCountries.filter((c) => ctx.plan.markets.includes(c as never));
  if (!euWanted.length && !scraperWanted.length) throw new SkipScout("ningún mercado con anuncios de Meta en la misión");
  const errors: Array<{ step: string; message: string }> = [];
  const jobs: Array<{ step: string; run: () => Promise<MetaAd[]> }> = [];
  for (const kw of ctx.plan.keywords) {
    if (euWanted.length) jobs.push({ step: `Graph ads_archive EU «${kw}»`, run: async () => {
      ctx.log(`→ Graph API ads_archive (${p.graphCountries.join(", ")}, ad_type=ALL): «${kw}»`);
      const ads = await ctx.sources.metaGraph(kw, p.graphCountries, (page, n) => ctx.log(`← página ${page}: ${n} anuncios`));
      return ads.filter((a) => a.countries.some((c) => euWanted.includes(c)));
    } });
    for (const c of scraperWanted) jobs.push({ step: `Ad Library ${c} «${kw}»`, run: async () => {
      ctx.log(`→ Ad Library ${c} (scraper): «${kw}»`);
      const ads = await ctx.sources.metaScraper(kw, c);
      ctx.log(`← Ad Library ${c}: ${ads.length} anuncios`);
      return ads;
    } });
  }
  const results = await settle(jobs, errors, (d, t) => ctx.progress(0.1 + 0.7 * (d / t), `${d}/${t} consultas`));
  if (!results.length) throw new Error(`todas las consultas de anuncios fallaron: ${errors.map((e) => e.message).join(" · ")}`);

  const byId = new Map<string, MetaAd>();
  for (const r of results) for (const ad of r.value) {
    const prev = byId.get(ad.id);
    if (prev) prev.countries = [...new Set([...prev.countries, ...ad.countries])];
    else byId.set(ad.id, { ...ad, countries: [...ad.countries] });
  }
  const fetched = [...byId.values()];
  const kept = fetched.filter((a) => daysActive(a, ctx.now) >= p.minDaysActive);
  const dropped = fetched.filter((a) => daysActive(a, ctx.now) < p.minDaysActive);
  if (dropped.length) ctx.log(`✕ ruido: ${dropped.length} anuncios con menos de ${p.minDaysActive} días activos`);

  // Scaling signal: how many ads the same advertiser runs, and where
  const byPage = new Map<string, MetaAd[]>();
  for (const a of kept) byPage.set(a.pageId || a.pageName, [...(byPage.get(a.pageId || a.pageName) ?? []), a]);
  const scores: Record<string, ItemScore> = {};
  const insights: Record<string, AdInsight> = {};
  const totals = { angles: {} as Record<string, number>, offers: {} as Record<string, number>, funnels: {} as Record<string, number> };
  for (const a of kept) {
    const group = byPage.get(a.pageId || a.pageName)!;
    const countries = [...new Set(group.flatMap((g) => g.countries))];
    scores[a.id] = scoreAd(a, { variants: group.length, countries: countries.length }, ctx.now, ctx.policy);
    const text = `${a.title} ${a.body} ${a.description}`;
    const link = a.linkUrl || a.caption;
    const days = daysActive(a, ctx.now);
    const ins: AdInsight = { days, winner: days >= p.winnerDays && !a.stopDate, angles: classifyAngles(text, ctx.policy), offers: detectOffers(text, ctx.policy),
      funnel: classifyFunnel(link, ctx.policy), domain: domainOf(link), variants: group.length, countries };
    insights[a.id] = ins;
    for (const x of ins.angles) totals.angles[x] = (totals.angles[x] ?? 0) + 1;
    for (const x of ins.offers) totals.offers[x] = (totals.offers[x] ?? 0) + 1;
    totals.funnels[ins.funnel] = (totals.funnels[ins.funnel] ?? 0) + 1;
  }
  const ranked = [...kept].sort((a, b) => scores[b.id]!.score - scores[a.id]!.score || a.id.localeCompare(b.id));
  // one finding per advertiser (its longest-running ad)
  const seenPages = new Set<string>();
  const findings: Finding[] = [];
  for (const a of ranked) {
    const ins = insights[a.id]!;
    if (!ins.winner || seenPages.has(a.pageName)) continue;
    seenPages.add(a.pageName);
    findings.push({ id: `winner-${a.id}`, severity: "OPPORTUNITY", title: `Anuncio ganador: ${a.title || a.pageName} (${a.pageName})`,
      detail: `${ins.days} días activo, ${ins.variants} variantes en ${ins.countries.join("/")}; ángulos ${ins.angles.join(", ") || "—"}; ` +
        `oferta ${ins.offers.join(", ") || "ninguna"}; embudo ${ins.funnel} (${ins.domain || "sin dominio"})`,
      evidence: byPage.get(a.pageId || a.pageName)!.map((g) => g.id), metrics: { days: ins.days, variants: ins.variants, score: scores[a.id]!.score } });
    if (findings.length >= 6) break;
  }
  const amazonFunnel = kept.filter((a) => insights[a.id]!.funnel === "AMAZON");
  if (amazonFunnel.length) findings.push({ id: "funnel-amazon", severity: "RISK", title: "Competidores que llevan tráfico de Meta a Amazon",
    detail: "Hay marcas pagando por enviar tráfico externo a su ficha de Amazon: suben su BSR y la barrera.", evidence: amazonFunnel.map((a) => a.id), metrics: {} });
  ctx.progress(0.95, "informe listo");
  ctx.log(`✓ ${kept.length} anuncios válidos, ${findings.filter((f) => f.severity === "OPPORTUNITY").length} anunciantes ganadores`);

  return finalizeReport(ctx, {
    kind: "META_ADS", sources: kept.map((a) => a.source), items: ranked, scores, findings, errors,
    markets: [...euWanted, ...scraperWanted],
    stats: { fetched: fetched.length, kept: kept.length, dropped: dropped.length ? { [`menos de ${p.minDaysActive} días activo`]: dropped.length } : {} },
    extra: { ads: insights, ...totals, droppedExamples: dropped.map((a) => ({ name: `${a.pageName}: ${a.title || a.body.slice(0, 40)}`, reason: `${daysActive(a, ctx.now)} días activo (< ${p.minDaysActive})` })) },
  });
}
