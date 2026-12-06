import {
  canonicalJson, deriveComplianceRequirements, estimateAmazonUsFbaFee, MARKETPLACE_PROFILES, piecewise, sha256,
  type MarketplaceId, type ProductAttributes, type Region,
} from "@evolvix/gatekeeper";
import { growth7d } from "../analysis/scoring.js";
import { complianceAttributes, idf, similarity, slug, tokens } from "../analysis/text.js";
import { INTEL_POLICY, type IntelPolicy } from "../policy.js";
import type { ArbitrageGap } from "../scouts/arbitrage.js";
import type { AdInsight } from "../scouts/meta.js";
import type {
  Conflict, FactoryOffer, IntelligenceReport, ItemScore, ManagerBrief, MetaAd, MissionPlan, Opportunity, PresenceListing,
  ReportKind, ScreeningMargin, TikTokProduct,
} from "../types.js";

export const MANAGER_KEY = "HEAD_MARKET_INTEL";

/** What each scout delivered (or why not). The Manager never calls a source: it only reads reports. */
export interface ScoutOutcome {
  agentKey: string;
  kind: ReportKind;
  status: "OK" | "FAILED" | "SKIPPED";
  report?: IntelligenceReport;
  detail?: string;
}

export interface ManagerStep { type: "manager.conflict" | "manager.filtered" | "manager.log"; data: Record<string, unknown> }

type Member =
  | { kind: "tiktok"; id: string; tokens: string[]; item: TikTokProduct; score: ItemScore }
  | { kind: "gap"; id: string; tokens: string[]; gap: ArbitrageGap };

interface Cluster { members: Member[]; ads: MetaAd[]; offers: FactoryOffer[] }

const round4 = (x: number) => Math.round(x * 1e4) / 1e4;
const round2 = (x: number) => Math.round(x * 100) / 100;
const pct = (x: number) => `${(x * 100).toFixed(0)} %`;

const ATTRIBUTE_KEYS: Array<keyof ProductAttributes> = [
  "fragile", "containsBattery", "lithiumBattery", "containsLiquid", "aerosol", "containsChemicals", "isElectrical", "isWireless",
  "isChildrenProduct", "isToy", "foodContact", "isCosmetic", "isDietarySupplement", "isMedicalDevice", "isTextile",
];

/**
 * Head of Market Intelligence & Viral Trends (level 2). Pure function over the scouts' reports:
 *  1. entity resolution — TikTok products and arbitrage anchors (Amazon listings) grouped by IDF cosine
 *     similarity of their canonicalised titles (cross-language lexicon); ads and factory offers attached to
 *     the closest group;
 *  2. scoring — viral, ads, sourcing, arbitrage and screening margin (policy weights); missing → 0, and the
 *     share of weight with data sets the confidence;
 *  3. conflicts — contradictions between sources resolved by fixed rules (the «debate» is recorded);
 *  4. noise — what is discarded and why.
 */
export function consolidateMarketIntelligence(
  outcomes: ScoutOutcome[], plan: MissionPlan, now: Date, policy: IntelPolicy = INTEL_POLICY,
): { brief: ManagerBrief; steps: ManagerStep[] } {
  const steps: ManagerStep[] = [];
  const log = (message: string) => steps.push({ type: "manager.log", data: { message } });
  const get = (kind: ReportKind) => outcomes.find((o) => o.kind === kind && o.status === "OK")?.report;
  const tt = get("TIKTOK");
  const meta = get("META_ADS");
  const fac = get("FACTORY");
  const arb = get("ARBITRAGE");
  const h10 = get("HELIUM10");

  const tiktokItems = (tt?.items ?? []) as unknown as TikTokProduct[];
  const ads = (meta?.items ?? []) as unknown as MetaAd[];
  const adInsight = (meta?.extra.ads ?? {}) as Record<string, AdInsight>;
  const offers = (fac?.items ?? []) as unknown as FactoryOffer[];
  const unitCost = (fac?.extra.unitCostUsd ?? {}) as Record<string, number>;
  const listings = new Map(((arb?.items ?? []) as unknown as PresenceListing[]).map((l) => [l.id, l]));
  const gaps = (arb?.extra.gaps ?? []) as ArbitrageGap[];
  const hooksByProduct = (tt?.extra.hooksByProduct ?? {}) as Record<string, Record<string, number>>;

  // ─── 1. Entity resolution ──────────────────────────────────────────────────
  const adText = (a: MetaAd) => `${a.title} ${a.description}`;
  const corpus = [
    ...tiktokItems.map((t) => tokens(t.title, policy)), ...gaps.map((g) => tokens(g.title, policy)),
    ...ads.map((a) => tokens(adText(a), policy)), ...offers.map((o) => tokens(o.title, policy)),
  ];
  const weights = idf(corpus);
  const anchors: Member[] = [
    ...[...gaps].sort((a, b) => b.sourceStrength - a.sourceStrength || a.listingId.localeCompare(b.listingId))
      .map((g): Member => ({ kind: "gap", id: g.listingId, tokens: tokens(g.title, policy), gap: g })),
    ...[...tiktokItems].sort((a, b) => (tt!.scores[b.id]?.score ?? 0) - (tt!.scores[a.id]?.score ?? 0) || a.id.localeCompare(b.id))
      .map((t): Member => ({ kind: "tiktok", id: t.id, tokens: tokens(t.title, policy), item: t, score: tt!.scores[t.id]! })),
  ];
  const clusters: Cluster[] = [];
  const closest = (tk: string[]) => {
    let best: Cluster | null = null;
    let bestSim = policy.match.minSimilarity;
    for (const c of clusters) {
      const s = Math.max(...c.members.map((m) => similarity(tk, m.tokens, weights)));
      if (s >= bestSim) { best = c; bestSim = s; }
    }
    return best;
  };
  for (const m of anchors) {
    const c = closest(m.tokens);
    if (c) c.members.push(m);
    else clusters.push({ members: [m], ads: [], offers: [] });
  }
  let unmatchedAds = 0;
  for (const a of ads) { const c = closest(tokens(adText(a), policy)); if (c) c.ads.push(a); else unmatchedAds++; }
  let unmatchedOffers = 0;
  for (const o of offers) { const c = closest(tokens(o.title, policy)); if (c) c.offers.push(o); else unmatchedOffers++; }
  log(`Resolución de entidades: ${anchors.length} anclas → ${clusters.length} productos; ${ads.length - unmatchedAds}/${ads.length} anuncios y ${offers.length - unmatchedOffers}/${offers.length} ofertas de fábrica asignados`);

  // ─── 2. Scoring ────────────────────────────────────────────────────────────
  const regions: Region[] = [...new Set(plan.markets.map((m): Region => (m === "US" ? "US" : m === "UK" ? "UK" : "EU")))];
  const w = policy.opportunity.weights;
  const conflicts: Conflict[] = [];
  const noise: ManagerBrief["noise"] = { dropped: 0, reasons: {}, examples: [] };
  const addExample = (ex: { name: string; reason: string }) => {
    if (noise.examples.length < 30 && !noise.examples.some((e) => e.name === ex.name && e.reason === ex.reason)) noise.examples.push(ex);
  };
  const drop = (name: string, reason: string, bucket: string) => {
    noise.dropped++;
    noise.reasons[bucket] = (noise.reasons[bucket] ?? 0) + 1;
    addExample({ name, reason });
  };

  const opportunities: Opportunity[] = [];
  for (const c of clusters) {
    const tks = c.members.filter((m): m is Extract<Member, { kind: "tiktok" }> => m.kind === "tiktok");
    const gps = c.members.filter((m): m is Extract<Member, { kind: "gap" }> => m.kind === "gap").map((m) => m.gap);
    const usListing = gps.map((g) => listings.get(`AMAZON_US-${g.asin}`)).find((l) => l);
    const enTitle = tks.find((t) => t.item.market === "US" || t.item.market === "UK")?.item.title;
    const name = (usListing?.title ?? enTitle ?? gps[0]?.title ?? tks[0]!.item.title).trim();
    const key = slug(name);

    const opp: Opportunity = {
      key, name, score: 0, components: { viral: null, ads: null, sourcing: null, arbitrage: null, margin: null }, coverage: 0, confidence: "LOW",
      evidence: { tiktok: tks.map((t) => t.id), ads: c.ads.map((a) => a.id), factory: c.offers.map((o) => o.id), presence: [] },
      margins: [], compliance: [], attributes: [], conflicts: [], reasons: [],
    };
    const img = tks[0]?.item.imageUrl ?? usListing?.imageUrl ?? gps.map((g) => listings.get(g.listingId)?.imageUrl).find(Boolean) ?? c.offers[0]?.imageUrl;
    if (img) opp.imageUrl = img;

    // viral
    if (tks.length) {
      const best = [...tks].sort((a, b) => b.score.score - a.score.score)[0]!;
      const hooks: Record<string, number> = {};
      for (const t of tks) for (const [k, v] of Object.entries(hooksByProduct[t.id] ?? {})) hooks[k] = (hooks[k] ?? 0) + v;
      const us = tks.find((t) => t.item.market === "US")?.item;
      opp.components.viral = best.score.score;
      opp.tiktok = {
        markets: tks.map((t) => t.item.market), dailySales: Math.round(tks.reduce((s, t) => s + t.item.sales7d / 7, 0)),
        growth7d: round4(growth7d(best.item)), creators: tks.reduce((s, t) => s + t.item.creators, 0), commissionRate: best.item.commissionRate, engagementRate: best.item.engagementRate,
        price: (us ?? best.item).price, currency: (us ?? best.item).currency, hooks,
        euDailySales: Math.round(tks.filter((t) => t.item.market !== "US").reduce((s, t) => s + t.item.sales7d / 7, 0)),
      };
    }
    // ads
    if (c.ads.length && meta) {
      const ins = c.ads.map((a) => adInsight[a.id]!).filter(Boolean);
      const agg = (f: (i: AdInsight) => string[]) => ins.flatMap(f).reduce<Record<string, number>>((m, k) => ({ ...m, [k]: (m[k] ?? 0) + 1 }), {});
      opp.components.ads = Math.max(...c.ads.map((a) => meta.scores[a.id]?.score ?? 0));
      opp.ads = {
        count: c.ads.length, maxDaysActive: Math.max(...ins.map((i) => i.days)), winners: ins.filter((i) => i.winner).length,
        angles: agg((i) => i.angles), offers: [...new Set(ins.flatMap((i) => i.offers))], funnels: agg((i) => [i.funnel]),
        countries: [...new Set(c.ads.flatMap((a) => a.countries))].sort(),
      };
    }
    // sourcing
    const bestOffer = [...c.offers].sort((a, b) => (fac!.scores[b.id]?.score ?? 0) - (fac!.scores[a.id]?.score ?? 0) || (unitCost[a.id] ?? 0) - (unitCost[b.id] ?? 0))[0];
    if (bestOffer && fac) {
      opp.components.sourcing = fac.scores[bestOffer.id]!.score;
      opp.factory = { offerId: bestOffer.id, platform: bestOffer.platform, supplier: bestOffer.supplierName, unitCostUsd: unitCost[bestOffer.id]!,
        moq: bestOffer.moq, productionDays: bestOffer.productionDays, oem: bestOffer.oem || bestOffer.privateLabel, incoterm: bestOffer.incoterm, offers: c.offers.length };
    }
    // arbitrage
    const bestGap = [...gps].sort((a, b) => b.bestGap - a.bestGap)[0];
    if (bestGap) {
      opp.components.arbitrage = bestGap.bestGap;
      opp.arbitrage = { gapScore: bestGap.bestGap, bestTarget: bestGap.best, perMarket: bestGap.perMarket, usStrength: bestGap.sourceStrength,
        direction: bestGap.bestGap > 0 ? bestGap.direction : "NONE" };
      for (const g of gps) {
        opp.evidence.presence.push(g.listingId, ...Object.values(g.targets).map((t) => t.listingId).filter((x): x is string => !!x),
          ...Object.values(g.matches).filter((x): x is string => !!x));
      }
      opp.evidence.presence = [...new Set(opp.evidence.presence)];
    }
    // screening margins (estimates for ranking only)
    if (opp.factory) {
      const cost = opp.factory.unitCostUsd;
      const amazonListings = opp.evidence.presence.map((id) => listings.get(id)).filter((l): l is PresenceListing =>
        !!l && l.marketplace.startsWith("AMAZON_") && l.price !== undefined && !!l.fees && plan.markets.includes(l.marketplace.slice(7) as never));
      for (const l of amazonListings) opp.margins.push(screeningMargin(l, cost, policy));
      if (!amazonListings.some((l) => l.marketplace === "AMAZON_US") && plan.markets.includes("US")) {
        const tUs = tks.find((t) => t.item.market === "US")?.item;
        const pack = bestOffer?.packageCm && bestOffer.packageKg ? { ...bestOffer.packageCm, weightKg: bestOffer.packageKg } : null;
        if (tUs && pack) {
          const fba = estimateAmazonUsFbaFee(pack).fee;
          const referral = tUs.price * policy.screening.defaultReferralRate;
          const landed = cost * policy.screening.landedFactor.US;
          opp.margins.push({ region: "US", marketplace: "AMAZON_US", price: tUs.price, currency: "USD", netRevenue: tUs.price, landedCost: round2(landed),
            referralFee: round2(referral), fulfillmentFee: round2(fba), margin: round4((tUs.price - referral - fba - landed) / tUs.price), estimated: true,
            assumptions: [`precio de TikTok Shop US (sin ficha en Amazon con tarifas)`, `comisión por defecto ${pct(policy.screening.defaultReferralRate)}`,
              `FBA de referencia por medidas de fábrica`, `coste aterrizado ≈ FOB × ${policy.screening.landedFactor.US}`] });
        }
      }
      const valid = opp.margins.map((m) => m.margin).filter((m): m is number => m !== null);
      if (valid.length) opp.components.margin = round4(piecewise(Math.max(...valid), policy.opportunity.marginCurve));
    }
    // compliance (attributes inferred from the titles, rules from the Gatekeeper)
    const text = [name, ...tks.map((t) => t.item.title), ...c.offers.map((o) => o.title)].join(" · ");
    opp.attributes = complianceAttributes(text, policy);
    if (opp.attributes.length) {
      const attrs = Object.fromEntries(ATTRIBUTE_KEYS.map((k) => [k, opp.attributes.includes(k)])) as unknown as ProductAttributes;
      opp.compliance = deriveComplianceRequirements(attrs, regions, { patentRisk: "LOW", trademarkConflict: false, gatedCategory: false })
        .map((r) => ({ code: r.code, region: r.region, title: r.title }));
    }

    // score and coverage
    const comp = opp.components;
    const raw = w.viral * (comp.viral ?? 0) + w.ads * (comp.ads ?? 0) + w.sourcing * (comp.sourcing ?? 0) + w.arbitrage * (comp.arbitrage ?? 0) + w.margin * (comp.margin ?? 0);
    const total = w.viral + w.ads + w.sourcing + w.arbitrage + w.margin;
    opp.coverage = round4(((comp.viral !== null ? w.viral : 0) + (comp.ads !== null ? w.ads : 0) + (comp.sourcing !== null ? w.sourcing : 0)
      + (comp.arbitrage !== null ? w.arbitrage : 0) + (comp.margin !== null ? w.margin : 0)) / total);
    opp.score = round4(raw / total);
    opp.confidence = opp.coverage >= 0.85 ? "HIGH" : opp.coverage >= policy.opportunity.lowConfidence ? "MEDIUM" : "LOW";
    opp.reasons = reasonsFor(opp);

    // ─── 3. Conflicts ─────────────────────────────────────────────────────────
    const mine: Conflict[] = [];
    const conflict = (type: Conflict["type"], title: string, positions: Conflict["positions"], resolution: string, effect: Conflict["effect"]) => {
      const cf: Conflict = { id: `${type}-${key}`, type, opportunityKey: key, title, positions, resolution, effect };
      mine.push(cf);
      opp.conflicts.push(cf.id);
    };
    const cr = policy.conflicts;
    if (comp.viral !== null && comp.viral >= cr.viralNotProfitable.minViral && (opp.ads?.maxDaysActive ?? 0) < cr.viralNotProfitable.maxAdDays) {
      opp.score = round4(Math.max(0, opp.score - cr.viralNotProfitable.penalty));
      conflict("VIRAL_NOT_PROFITABLE", "Viral en TikTok, pero nadie sostiene anuncios", [
        { agentKey: "SCOUT_TIKTOK", says: `puntuación viral ${pct(comp.viral)} (${opp.tiktok?.dailySales} ventas/día)` },
        { agentKey: "SCOUT_META", says: opp.ads ? `el anuncio más longevo lleva ${opp.ads.maxDaysActive} días` : "ningún anuncio activo" },
      ], `Pico orgánico sin prueba de rentabilidad pagada: −${cr.viralNotProfitable.penalty * 100} puntos. Validar CPA antes de comprar stock.`, "PENALISED");
    }
    const tUsPrice = tks.find((t) => t.item.market === "US")?.item.price;
    if (usListing?.price !== undefined && tUsPrice !== undefined && Math.abs(tUsPrice - usListing.price) / usListing.price > cr.priceMismatchPct) {
      conflict("PRICE_MISMATCH", "Precios incompatibles entre TikTok Shop y Amazon US", [
        { agentKey: "SCOUT_TIKTOK", says: `$${tUsPrice.toFixed(2)} en TikTok Shop US` },
        { agentKey: "SCOUT_ARBITRAGE", says: `$${usListing.price.toFixed(2)} Buy Box en Amazon US (SP-API)` },
      ], "Prevalece el precio de SP-API (fuente oficial) para el margen.", "NOTED");
    }
    const bestMargin = Math.max(...opp.margins.map((m) => m.margin ?? -Infinity));
    if (opp.margins.length && bestMargin < cr.marginKill) {
      conflict("MARGIN_KILL", "La economía no aguanta", [
        { agentKey: "SCOUT_FACTORY", says: `coste $${opp.factory!.unitCostUsd.toFixed(2)} ${opp.factory!.incoterm}` },
        { agentKey: "SCOUT_ARBITRAGE", says: opp.margins.map((m) => `${m.marketplace.slice(7)} ${m.currency} ${m.price.toFixed(2)}`).join(" · ") },
      ], `Mejor margen de cribado ${pct(bestMargin)} < ${pct(cr.marginKill)}: se descarta aunque haya demanda.`, "DISCARDED");
    }
    if ((opp.arbitrage?.direction === "US_TO_EU") && (opp.tiktok?.euDailySales ?? 0) >= cr.euWindowClosing.minTiktokEuDailySales) {
      conflict("EU_WINDOW_CLOSING", "El hueco europeo se está cerrando", [
        { agentKey: "SCOUT_ARBITRAGE", says: `hueco ${pct(opp.arbitrage.gapScore)} en ${opp.arbitrage.bestTarget?.slice(7) ?? "EU"}` },
        { agentKey: "SCOUT_TIKTOK", says: `${opp.tiktok!.euDailySales} ventas/día ya en TikTok Shop UK/ES/DE` },
      ], "La ventana existe pero otros vendedores la están ocupando: prioridad alta, decidir esta semana.", "BOOSTED_URGENCY");
    }
    const temu = opp.evidence.presence.map((id) => listings.get(id)).find((l) => l?.marketplace === "TEMU_US");
    if (temu?.price !== undefined && usListing?.price && temu.price / usListing.price < cr.temuPricePressure) {
      conflict("TEMU_PRICE_PRESSURE", "Temu vende lo mismo mucho más barato", [
        { agentKey: "SCOUT_ARBITRAGE", says: `Temu $${temu.price.toFixed(2)} frente a $${usListing.price.toFixed(2)} en Amazon US (${pct(temu.price / usListing.price)})` },
      ], "Riesgo de guerra de precios: diferenciar (bundle, calidad, marca) antes de entrar.", "FLAGGED");
    }
    const retail = opp.evidence.presence.map((id) => listings.get(id)).filter((l): l is PresenceListing => !!l?.amazonRetail);
    if (retail.length) {
      conflict("AMAZON_RETAIL", "Amazon Retail vende este producto", [
        { agentKey: "SCOUT_ARBITRAGE", says: retail.map((l) => `Amazon ${l.marketplace.slice(7)}`).join(", ") },
      ], "Amazon gana la Buy Box en esos mercados: excluirlos o competir con variante propia.", "FLAGGED");
    }
    if (opp.compliance.length && opp.attributes.some((a) => a !== "isTextile")) {
      conflict("COMPLIANCE_REVIEW", "Requisitos regulatorios a validar", [
        { agentKey: "HEAD_MARKET_INTEL", says: `atributos detectados: ${opp.attributes.join(", ")}` },
      ], `${opp.compliance.length} requisitos (${[...new Set(opp.compliance.map((r) => r.code))].slice(0, 6).join(", ")}) pasan al Agente Compliance en la validación de 12 puntos.`, "FLAGGED");
    }

    // ─── 4. Noise ─────────────────────────────────────────────────────────────
    if (opp.score < policy.opportunity.minScore && !opp.conflicts.some((id) => id.startsWith("MARGIN_KILL"))) {
      drop(name, `puntuación ${opp.score.toFixed(2)} < ${policy.opportunity.minScore}`, "puntuación baja tras el cruce");
      steps.push({ type: "manager.filtered", data: { name, reason: `puntuación ${opp.score.toFixed(2)} < ${policy.opportunity.minScore}` } });
      continue;
    }
    // the debate is recorded only for what reaches Jarvis
    for (const cf of mine) { conflicts.push(cf); steps.push({ type: "manager.conflict", data: { ...cf, name } }); }
    opportunities.push(opp);
  }

  // scouts' own noise
  for (const o of outcomes) {
    if (!o.report) continue;
    for (const [reason, n] of Object.entries(o.report.stats.dropped)) {
      noise.dropped += n;
      noise.reasons[`${o.agentKey}: ${reason}`] = (noise.reasons[`${o.agentKey}: ${reason}`] ?? 0) + n;
    }
    for (const ex of ((o.report.extra.droppedExamples ?? []) as Array<{ name: string; reason: string }>)) addExample(ex);
  }
  if (unmatchedAds) { noise.dropped += unmatchedAds; noise.reasons["anuncios sin producto identificable"] = unmatchedAds; }
  if (unmatchedOffers) { noise.dropped += unmatchedOffers; noise.reasons["ofertas de fábrica sin demanda detectada"] = unmatchedOffers; }

  for (const o of outcomes) {
    if (o.status === "OK") continue;
    const cf: Conflict = { id: `MISSING_SOURCE-${o.agentKey}`, type: "MISSING_SOURCE", opportunityKey: null,
      title: `Fuente ausente: ${o.agentKey}`, positions: [{ agentKey: o.agentKey, says: o.detail ?? (o.status === "SKIPPED" ? "omitido" : "falló") }],
      resolution: `Se consolida sin ${o.kind}: el peso de esa fuente cuenta 0 y baja la confianza.`, effect: "NOTED" };
    conflicts.push(cf);
    steps.push({ type: "manager.conflict", data: { ...cf } });
  }

  opportunities.sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
  const h10Summary = h10?.extra.summary as ManagerBrief["nicheContext"]["helium10"] | undefined;
  const reliability = (r?: IntelligenceReport) => (r?.sources.length ? round4(r.sources.reduce((s, x) => s + policy.reliability[x], 0) / r.sources.length) : 0);
  const best = opportunities[0];
  const brief: ManagerBrief = {
    managerKey: MANAGER_KEY, query: plan.query, keywords: plan.keywords, markets: plan.markets, generatedAt: now.toISOString(), policyVersion: policy.version,
    headline: best
      ? `${opportunities.length} oportunidades tras cruzar ${outcomes.filter((o) => o.status === "OK").length} fuentes; la mejor: ${best.name} (${(best.score * 100).toFixed(0)}/100, confianza ${best.confidence})`
      : "Ninguna oportunidad supera el umbral tras cruzar las fuentes",
    sources: outcomes.map((o) => ({ agentKey: o.agentKey, kind: o.kind, status: o.status, items: o.report?.items.length ?? 0, reliability: reliability(o.report), ...(o.detail ? { detail: o.detail } : {}) })),
    opportunities, conflicts, noise,
    nicheContext: h10Summary ? { helium10: h10Summary } : {},
    inputHash: sha256(canonicalJson(outcomes.map((o) => ({ agent: o.agentKey, status: o.status, hash: o.report?.inputHash ?? null })))),
  };
  log(brief.headline);
  return { brief, steps };
}

/** Screening margin of an Amazon listing with SP-API fees: (net revenue − fees − landed) / net revenue. */
export function screeningMargin(l: PresenceListing, unitCostUsd: number, policy: IntelPolicy = INTEL_POLICY): ScreeningMargin {
  const mp = l.marketplace as MarketplaceId;
  const profile = MARKETPLACE_PROFILES[mp];
  const region = profile.region;
  const vat = profile.vatRate;
  const price = l.price!;
  const net = price / (1 + vat);
  const fx = policy.screening.fxPerUsd[l.currency as "USD" | "EUR" | "GBP"] ?? 1;
  const landed = unitCostUsd * fx * policy.screening.landedFactor[region];
  const referral = l.fees!.referralFee;
  const fba = l.fees!.fulfillmentFee;
  const margin = (net - referral - (fba ?? 0) - landed) / net;
  return {
    region, marketplace: mp, price, currency: l.currency, netRevenue: round2(net), landedCost: round2(landed), referralFee: round2(referral),
    fulfillmentFee: fba === null ? null : round2(fba), margin: round4(margin), estimated: true,
    assumptions: [
      `tarifas ${l.fees!.source}`, ...(vat ? [`precio con IVA ${pct(vat)} → ingreso neto ${round2(net)}`] : []),
      `coste aterrizado ≈ FOB $${unitCostUsd.toFixed(2)} × ${policy.screening.landedFactor[region]}${fx !== 1 ? ` × ${fx} ${l.currency}/USD` : ""}`,
      ...(fba === null ? ["sin tarifa FBA en la estimación"] : []),
    ],
  };
}

function reasonsFor(o: Opportunity): string[] {
  const r: string[] = [];
  if (o.tiktok) r.push(`TikTok Shop ${o.tiktok.markets.join("/")}: ${o.tiktok.dailySales} ventas/día, ${o.tiktok.growth7d >= 0 ? "+" : ""}${pct(o.tiktok.growth7d)} semanal, ${o.tiktok.creators} creadores`);
  if (o.ads) r.push(`${o.ads.count} anuncios en Meta (máx. ${o.ads.maxDaysActive} días${o.ads.winners ? `, ${o.ads.winners} ganadores` : ""})`);
  if (o.factory) r.push(`Fábrica: $${o.factory.unitCostUsd.toFixed(2)} ${o.factory.incoterm}, MOQ ${o.factory.moq}${o.factory.productionDays !== null ? `, ${o.factory.productionDays} días` : ""}`);
  if (o.arbitrage && o.arbitrage.bestTarget) r.push(`Hueco de arbitraje ${(o.arbitrage.gapScore * 100).toFixed(0)}/100 hacia ${o.arbitrage.bestTarget.slice(7)}`);
  const ms = o.margins.filter((m) => m.margin !== null);
  if (ms.length) r.push(`Margen de cribado ${ms.map((m) => `${m.marketplace.slice(7)} ${pct(m.margin!)}`).join(" · ")} (estimado)`);
  return r;
}
