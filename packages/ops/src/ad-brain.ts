/**
 * Ad brain of the Head of Marketing (2026-12-19): the modular ad-testing method — 50 hooks × 3 bodies × 3 calls to action = 450 ads.
 *
 * Nobody knows which hook wins before it runs, so you do not write 450 ads: you record 50 hooks (the first ~5 seconds, each from a
 * different angle), 3 to 5 meaty bodies (teaching, belief-breaking, demonstration) and 3 calls to action, and the editor combines them.
 * After the test the numbers say which hooks stop the scroll (top 5), which body keeps people watching and which call to action makes
 * them click and buy. The winners become the control; the top hooks are shot again with a different background, and new hooks — more
 * of the angles that won — try to beat the control. Every round the brain learns which angles work for this product.
 *
 * Pure and deterministic: hooks, bodies and calls to action are versioned templates filled only with measured data (the competitors'
 * fixable defects, keywords and their search volume, the real price and measures). Nothing is promised that the factory cannot fix or
 * a certificate does not back. A person records and publishes the ads; the system writes, combines, reads the results and decides.
 */
import type { CandidateInput } from "@evolvix/gatekeeper";
import { STUDIO_POLICY } from "./studio.js";

export type AdAngle = "PROBLEM" | "DEMO" | "BEFORE_AFTER" | "POV" | "QUESTION" | "SHOCK" | "OFFER" | "SOCIAL_PROOF";
export type MeatType = "TEACHING" | "BELIEF_BREAKING" | "DEMONSTRATION";
export type CtaType = "DIRECT" | "OFFER" | "RISK_REVERSAL";

export const AD_BRAIN_POLICY = {
  version: "evolvix-adbrain-2026.12",
  matrix: { hooks: 50, meats: 3, ctas: 3, hookSeconds: 5, meatSeconds: "15-30" },
  angleNames: {
    PROBLEM: "Problema", DEMO: "Demostración", BEFORE_AFTER: "Antes y después", POV: "POV", QUESTION: "Pregunta",
    SHOCK: "Sorpresa", OFFER: "Oferta", SOCIAL_PROOF: "Prueba social (datos de mercado)",
  } as Record<AdAngle, string>,
  /**
   * Hook templates (English, US). Placeholders: {item} keyword of the product, {pain} competitors' defect, {promise} its fix,
   * {keyword} a search term, {volume} its monthly searches, {price} our price, {coupon} the launch coupon. A template is only used
   * when every placeholder has a measured value.
   */
  hooks: {
    PROBLEM: [
      "Tired of {pain}?", "Stop putting up with {pain}.", "If your {item} {has} {pain}, watch this.", "{pain}? That's a design problem, not your fault.",
      "The #1 complaint about {item}: {pain}.", "I was done with {pain}.", "Nobody should still be dealing with {pain}.",
    ],
    DEMO: [
      "Watch {thisItem} in action. One take.", "{thisItem} {is} what I actually use every day.", "10 seconds. That's all it takes.",
      "Watch {thisItem} do {its} job.", "{promise}. Here's the proof.", "Let me show you {promise} in one shot.",
    ],
    BEFORE_AFTER: [
      "Before: {pain}. After: this.", "My old {item} vs {thisOne}.", "Same job, two brands. Only one passes the test.", "Day 1 vs day 90 with {thisItem}.",
    ],
    POV: [
      "POV: you finally found {aItem} without {pain}.", "POV: you stopped buying cheap {items}.", "POV: {promise} — for real this time.",
    ],
    QUESTION: [
      "Why {does} {everyItem} end up with {pain}?", "Do your {item} have {promise}?", "What should {aItem} cost? Less than {price}.",
      "Have you ever read the 1-star reviews before buying {aItem}?", "Why are we still putting up with {pain}?",
    ],
    SHOCK: [
      "I didn't believe {item} could fix {pain}.", "Nobody tells you this about {items}.", "I tested {pain} on purpose. Look.",
    ],
    OFFER: [
      "{coupon} off the {item} everyone is searching for.", "Launch week: {aItem} for less than {price}.", "{price}. That's it. No more {pain}.",
    ],
    SOCIAL_PROOF: [
      "{volume} people search for \"{keyword}\" every month. Here's why.", "\"{keyword}\" — searched {volume} times a month. This is the one to get.",
    ],
  } as Record<AdAngle, string[]>,
  /** English pains for the Spanish defect themes of the review mining (same keys as the studio glossary). */
  painGlossary: {
    "tapas que gotean": "leaky lids", "olor a silicona": "that silicone smell", "grietas tras lavavajillas": "cracks after the dishwasher",
    "batería que dura poco": "a battery that dies by noon", "se rompe": "breaking after a few weeks", "tamaño pequeño": "being smaller than it looks",
    "difícil de limpiar": "being impossible to clean", "instrucciones confusas": "confusing setup",
  } as Record<string, string>,
  meats: {
    TEACHING: "Here's what to check before you buy {aItem}: {checks}. This one: {proofs}. Measures: {measures}.",
    BELIEF_BREAKING: "You'd think {everyItem} {has} {pain}. It doesn't have to: {proof}. That's the difference.",
    DEMONSTRATION: "Watch: {shots}. No cuts, no tricks.",
  } as Record<MeatType, string>,
  /** Bodies when the competitors' reviews give no fixable defect: they teach and show with the real measures and price only. */
  meatsWithoutPains: {
    TEACHING: "Here's what to check before you buy {aItem}: the real measures ({measures}), what's in the box and the price ({price}). Check ours on screen.",
    BELIEF_BREAKING: "You don't need to pay more than {price} for {aItem} that {does} the job. Here's what you actually get.",
    DEMONSTRATION: "Watch: out of the box, set up and in use — one take, no cuts.",
  } as Record<MeatType, string>,
  meatNames: { TEACHING: "Enseñanza", BELIEF_BREAKING: "Romper una creencia", DEMONSTRATION: "Demostración" } as Record<MeatType, string>,
  ctas: {
    DIRECT: "Tap \"Shop now\" — {price} on Amazon.",
    OFFER: "Launch coupon: {coupon} off this week. Tap \"Shop now\".",
    RISK_REVERSAL: "Try it. Easy returns through Amazon if it's not for you.",
  } as Record<CtaType, string>,
  ctaNames: { DIRECT: "Directa", OFFER: "Oferta", RISK_REVERSAL: "Sin riesgo" } as Record<CtaType, string>,
  test: {
    /** Impressions each ad needs before its numbers mean anything. */
    minImpressionsPerAd: 1000,
    /** Reference CPM (USD per 1000 impressions) of Meta/TikTok in the US — a reference to size the test, not a measured price. */
    referenceCpmUsd: 10,
    /** Pooled samples below which a component is "not enough data". */
    minHookImpressions: 1500,
    minMeatViews: 400,
    minCtaHolds: 150,
    /** Empirical-Bayes shrinkage toward the pooled rate (pseudo-observations). */
    prior: { hook: 600, meat: 200, cta: 100, purchase: 2000 },
    topHooks: 5,
    /** Two-proportion z for "beats the control". */
    z: 1.96,
    minControlPurchases: 3,
  },
  nextRound: {
    /** The top hooks are shot again with a different background (the words stay). */
    backgrounds: ["exterior con luz natural", "cocina o lugar de uso real", "fondo liso del color de la marca"],
    backgroundsPerHook: 2,
    newHooks: 20,
    /** New hooks come first from the angles that won (the best `bestAngles`), then from the rest. */
    bestAngles: 2,
  },
} as const;

export type AdBrainPolicy = typeof AD_BRAIN_POLICY;

export interface AdHook { id: string; angle: AdAngle; text: string; background: string | null; parentId: string | null; origin: "NUEVO" | "GANADOR" }
export interface AdMeat { id: string; type: MeatType; text: string }
export interface AdCta { id: string; type: CtaType; text: string }
export interface AdVariant { id: string; hookId: string; meatId: string; ctaId: string; challenger: boolean }

export interface AdRoundPlan {
  policyVersion: string;
  round: number;
  productId: string;
  product: string;
  currency: string;
  hooks: AdHook[];
  meats: AdMeat[];
  ctas: AdCta[];
  ads: AdVariant[];
  /** The control from the previous round (null in round 1). */
  control: { adId: string; hookId: string; meatId: string; ctaId: string } | null;
  formula: string;
  production: { clips: number; hookClips: number; meatClips: number; ctaClips: number; ads: number; brief: string[] };
  budget: { impressions: number; referenceCpmUsd: number; spendUsd: number; note: string };
  /** Break-even cost per purchase: the profit per unit before ads (an ad that buys a customer for more loses money). */
  maxCpa: number | null;
  notes: string[];
}

export interface AdResult {
  adId: string;
  impressions: number;
  /** 3-second video views (the hook held the scroll). */
  views3s: number;
  /** Viewers who stayed through the body (ThruPlays / 15-second views). */
  holds: number;
  clicks: number;
  purchases: number;
  spend: number;
}

export interface ComponentStat {
  id: string;
  label: string;
  kind: string;
  sample: number;
  hits: number;
  rate: number | null;
  /** Shrunk toward the pooled rate (what ranks). */
  score: number | null;
  ci: [number, number] | null;
  enough: boolean;
  purchases: number;
  spend: number;
  cpa: number | null;
}

export interface AdAnalysis {
  policyVersion: string;
  round: number;
  matched: number;
  unknown: string[];
  totals: { impressions: number; views3s: number; holds: number; clicks: number; purchases: number; spend: number; hookRate: number | null; holdRate: number | null; ctr: number | null; cpa: number | null };
  hooks: ComponentStat[];
  topHooks: ComponentStat[];
  meats: ComponentStat[];
  bestMeat: ComponentStat | null;
  ctas: ComponentStat[];
  bestCta: ComponentStat | null;
  angles: Array<{ angle: AdAngle; name: string; hooks: number; impressions: number; rate: number | null; score: number | null }>;
  bestAngles: AdAngle[];
  ads: Array<{ adId: string; impressions: number; purchases: number; spend: number; cpa: number | null; profitable: boolean | null; purchaseRate: number | null }>;
  control: { adId: string; hookId: string; meatId: string; ctaId: string; why: string; purchaseRate: number | null; hookRate: number | null; cpa: number | null } | null;
  challengers: Array<{ adId: string; metric: "COMPRA" | "GANCHO"; rate: number; controlRate: number; z: number; beats: boolean }>;
  newControl: boolean;
  verdict: string;
  lessons: string[];
}

export interface AdBrainInput {
  productId: string;
  product: string;
  candidate: CandidateInput;
  /** Our selling price and profit per unit before ads (from the Director's plan, marketplace currency). */
  price: number;
  profitPerUnit: number | null;
  currency: string;
}

const pct = (x: number) => `${Math.round(x * 1000) / 10} %`;
const r4 = (x: number) => Math.round(x * 10000) / 10000;
const r2 = (x: number) => Math.round(x * 100) / 100;
const money = (x: number, cur: string) => (cur === "USD" ? `$${x.toFixed(2)}` : `${x.toFixed(2)} ${cur}`);
const pad = (n: number) => String(n).padStart(2, "0");
const fmtInt = (n: number) => Math.round(n).toLocaleString("en-US");

function fill(t: string, v: Record<string, string | undefined>): string | null {
  let ok = true;
  const out = t.replace(/\{(\w+)\}/g, (_, k: string) => { const x = v[k]; if (!x) ok = false; return x ?? ""; });
  if (!ok) return null;
  return out.charAt(0).toUpperCase() + out.slice(1);
}

/** Measured material the templates may use. */
function material(input: AdBrainInput, policy: AdBrainPolicy) {
  const c = input.candidate;
  const kws = [...c.signals.keywords].sort((a, b) => b.searchVolume - a.searchVolume || a.keyword.localeCompare(b.keyword));
  const item = kws[0]?.keyword ?? input.product.toLowerCase();
  const pains: Array<{ pain: string; promise: string; proof: string; share: number }> = [];
  for (const d of [...(c.reviews?.defectClusters ?? [])].sort((a, b) => b.shareOfNegativeReviews - a.shareOfNegativeReviews)) {
    const theme = d.theme.toLowerCase();
    const pain = policy.painGlossary[theme];
    const g = STUDIO_POLICY.defectGlossary[theme];
    if (!d.solvable || d.shareOfNegativeReviews < 0.1 || !pain || !g) continue;
    pains.push({ pain, promise: g.promise.toLowerCase(), proof: g.proof, share: d.shareOfNegativeReviews });
  }
  const dims = c.product.dimensions;
  const coupon = `${Math.round(STUDIO_POLICY.launch.couponShare * 100)}%`;
  // grammar for a keyword that may be plural ("food containers") or singular ("neck fan")
  const plural = /s$/i.test(item.trim());
  return {
    item, kws: kws.slice(0, 3), pains, coupon,
    grammar: plural
      ? { thisItem: `these ${item}`, aItem: item, items: item, everyItem: `all ${item}`, has: "have", is: "are", does: "do", its: "their", thisOne: "these" }
      : { thisItem: `this ${item}`, aItem: `${/^[aeiou]/i.test(item) ? "an" : "a"} ${item}`, items: `${item}s`, everyItem: `every ${item}`, has: "has", is: "is", does: "does", its: "its", thisOne: "this one" },
    price: money(input.price, input.currency),
    measures: dims ? `${dims.lengthCm} × ${dims.widthCm} × ${dims.heightCm} cm / ${(dims.lengthCm / 2.54).toFixed(1)} × ${(dims.widthCm / 2.54).toFixed(1)} × ${(dims.heightCm / 2.54).toFixed(1)} in` : undefined,
  };
}

/** Every hook the templates can write with the measured material, round-robin across angles (variety first). */
export function hookPool(input: AdBrainInput, policy: AdBrainPolicy = AD_BRAIN_POLICY): Array<{ angle: AdAngle; text: string }> {
  const m = material(input, policy);
  const byAngle = new Map<AdAngle, string[]>();
  for (const angle of Object.keys(policy.hooks) as AdAngle[]) {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const t of policy.hooks[angle]) {
      const fills: Array<Record<string, string | undefined>> = [];
      const base = { item: m.item, price: m.price, coupon: m.coupon, ...m.grammar };
      const pains = m.pains.length ? m.pains : [undefined];
      const kws = m.kws.length ? m.kws : [undefined];
      for (const p of pains) for (const k of kws) fills.push({ ...base, pain: p?.pain, promise: p?.promise, keyword: k?.keyword, volume: k ? fmtInt(k.searchVolume) : undefined });
      for (const v of fills) {
        const text = fill(t, v);
        if (text && !seen.has(text)) { seen.add(text); out.push(text); }
      }
    }
    byAngle.set(angle, out);
  }
  const result: Array<{ angle: AdAngle; text: string }> = [];
  for (let i = 0; ; i++) {
    let any = false;
    for (const angle of Object.keys(policy.hooks) as AdAngle[]) {
      const t = byAngle.get(angle)![i];
      if (t) { result.push({ angle, text: t }); any = true; }
    }
    if (!any) break;
  }
  return result;
}

function meatsFor(input: AdBrainInput, policy: AdBrainPolicy): AdMeat[] {
  const m = material(input, policy);
  const top = m.pains.slice(0, 3);
  const v = {
    item: m.item,
    ...m.grammar,
    pain: top[0]?.pain,
    proof: top[0]?.proof,
    checks: top.length ? top.map((p) => p.promise).join(", ") : undefined,
    proofs: top.length ? top.map((p) => p.proof).join("; ") : undefined,
    shots: top.length ? top.map((p) => p.proof).join(", then ") : undefined,
    measures: m.measures,
    price: m.price,
  };
  const out: AdMeat[] = [];
  (Object.keys(policy.meats) as MeatType[]).slice(0, policy.matrix.meats).forEach((type, i) => {
    const text = fill(policy.meats[type], v) ?? fill(policy.meatsWithoutPains[type], v);
    if (text) out.push({ id: `M${i + 1}`, type, text });
  });
  return out;
}

function ctasFor(input: AdBrainInput, policy: AdBrainPolicy): AdCta[] {
  const m = material(input, policy);
  return (Object.keys(policy.ctas) as CtaType[]).slice(0, policy.matrix.ctas).map((type, i) => ({ id: `C${i + 1}`, type, text: fill(policy.ctas[type], { price: m.price, coupon: m.coupon })! }));
}

function production(hooks: AdHook[], meats: AdMeat[], ctas: AdCta[], ads: number, policy: AdBrainPolicy): AdRoundPlan["production"] {
  return {
    hookClips: hooks.length, meatClips: meats.length, ctaClips: ctas.length, clips: hooks.length + meats.length + ctas.length, ads,
    brief: [
      `Se graban ${hooks.length + meats.length + ctas.length} clips, no ${ads} anuncios: ${hooks.length} ganchos de ≤ ${policy.matrix.hookSeconds} s, ${meats.length} cuerpos de ${policy.matrix.meatSeconds} s y ${ctas.length} llamadas a la acción.`,
      "El editor monta cada anuncio como gancho + cuerpo + llamada; el nombre del anuncio lleva su código (p. ej. H07-M2-C1) para leer los resultados.",
      "Mismo producto, misma luz y mismo audio en los cuerpos y las llamadas: lo único que cambia entre anuncios es la pieza que se prueba.",
      "Formato vertical 9:16 con subtítulos quemados (la mayoría lo ve sin sonido).",
    ],
  };
}

function budget(ads: number, policy: AdBrainPolicy): AdRoundPlan["budget"] {
  const impressions = ads * policy.test.minImpressionsPerAd;
  return {
    impressions, referenceCpmUsd: policy.test.referenceCpmUsd, spendUsd: r2((impressions / 1000) * policy.test.referenceCpmUsd),
    note: `${fmtInt(policy.test.minImpressionsPerAd)} impresiones por anuncio al CPM de referencia de ${money(policy.test.referenceCpmUsd, "USD")} (referencia, no un precio medido). Es aparte del PPC de Amazon del plan.`,
  };
}

/** Round 1: the full matrix. */
export function planAdRound(input: AdBrainInput, policy: AdBrainPolicy = AD_BRAIN_POLICY): AdRoundPlan {
  const pool = hookPool(input, policy);
  const hooks: AdHook[] = pool.slice(0, policy.matrix.hooks).map((h, i) => ({ id: `H${pad(i + 1)}`, angle: h.angle, text: h.text, background: null, parentId: null, origin: "NUEVO" }));
  const meats = meatsFor(input, policy);
  const ctas = ctasFor(input, policy);
  const ads: AdVariant[] = [];
  for (const h of hooks) for (const m of meats) for (const c of ctas) ads.push({ id: `${h.id}-${m.id}-${c.id}`, hookId: h.id, meatId: m.id, ctaId: c.id, challenger: false });
  const notes: string[] = [];
  const mat = material(input, policy);
  if (hooks.length < policy.matrix.hooks) notes.push(`Con los datos medidos salen ${hooks.length} ganchos distintos, no ${policy.matrix.hooks}: no se rellena con frases vacías. Más datos (reseñas minadas, keywords) dan más ganchos.`);
  if (!mat.pains.length) notes.push("Sin defectos corregibles de la competencia (reseñas 1-3★): no hay ganchos de problema ni cuerpos con prueba. Mina las reseñas del nicho.");
  if (meats.length < policy.matrix.meats) notes.push(`Solo ${meats.length} cuerpo(s): faltan promesas con prueba o las medidas del producto.`);
  notes.push("Ningún gancho promete lo que la fábrica no corrige ni lo que un certificado no respalda; la prueba social son búsquedas reales del mercado, no reseñas propias.");
  return {
    policyVersion: policy.version, round: 1, productId: input.productId, product: input.product, currency: input.currency,
    hooks, meats, ctas, ads, control: null,
    formula: `${hooks.length} ganchos × ${meats.length} cuerpos × ${ctas.length} llamadas = ${ads.length} anuncios`,
    production: production(hooks, meats, ctas, ads.length, policy), budget: budget(ads.length, policy),
    maxCpa: input.profitPerUnit !== null && input.profitPerUnit > 0 ? r2(input.profitPerUnit) : null, notes,
  };
}

// ── statistics ─────────────────────────────────────────────────────────────────────────────────────────────────
function wilson(hits: number, n: number, z = 1.96): [number, number] | null {
  if (n <= 0) return null;
  const p = hits / n;
  const d = 1 + (z * z) / n;
  const c = p + (z * z) / (2 * n);
  const m = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return [r4(Math.max(0, (c - m) / d)), r4(Math.min(1, (c + m) / d))];
}
/** Two-proportion z (pooled). */
function zTest(h1: number, n1: number, h2: number, n2: number): number {
  if (n1 <= 0 || n2 <= 0) return 0;
  const p = (h1 + h2) / (n1 + n2);
  const se = Math.sqrt(p * (1 - p) * (1 / n1 + 1 / n2));
  return se > 0 ? (h1 / n1 - h2 / n2) / se : 0;
}

function stat(id: string, label: string, kind: string, n: number, hits: number, pooled: number, prior: number, min: number, purchases: number, spend: number): ComponentStat {
  return {
    id, label, kind, sample: n, hits, rate: n > 0 ? r4(hits / n) : null, score: n > 0 ? r4((hits + prior * pooled) / (n + prior)) : null,
    ci: wilson(hits, n), enough: n >= min, purchases, spend: r2(spend), cpa: purchases > 0 ? r2(spend / purchases) : null,
  };
}
const byScore = (a: ComponentStat, b: ComponentStat) => (b.enough ? 1 : 0) - (a.enough ? 1 : 0) || (b.score ?? -1) - (a.score ?? -1) || a.id.localeCompare(b.id);

/** Read the results of a round: what stops the scroll, what keeps people watching, what makes them buy. */
export function analyzeAdRound(plan: AdRoundPlan, results: AdResult[], policy: AdBrainPolicy = AD_BRAIN_POLICY): AdAnalysis {
  const ads = new Map(plan.ads.map((a) => [a.id, a]));
  const hookById = new Map(plan.hooks.map((h) => [h.id, h]));
  const rows: Array<AdResult & { ad: AdVariant }> = [];
  const unknown: string[] = [];
  const merged = new Map<string, AdResult>();
  for (const r of results) {
    const id = adIdOf(r.adId);
    if (!id || !ads.has(id)) { unknown.push(r.adId); continue; }
    const prev = merged.get(id);
    merged.set(id, prev ? { adId: id, impressions: prev.impressions + r.impressions, views3s: prev.views3s + r.views3s, holds: prev.holds + r.holds, clicks: prev.clicks + r.clicks, purchases: prev.purchases + r.purchases, spend: prev.spend + r.spend } : { ...r, adId: id });
  }
  for (const [id, r] of [...merged].sort(([a], [b]) => a.localeCompare(b))) rows.push({ ...r, ad: ads.get(id)! });
  const sum = (f: (r: AdResult) => number, rs = rows) => rs.reduce((s, r) => s + f(r), 0);
  const T = { impressions: sum((r) => r.impressions), views3s: sum((r) => r.views3s), holds: sum((r) => r.holds), clicks: sum((r) => r.clicks), purchases: sum((r) => r.purchases), spend: sum((r) => r.spend) };
  const pHook = T.impressions ? T.views3s / T.impressions : 0;
  const pMeat = T.views3s ? T.holds / T.views3s : 0;
  const pCta = T.holds ? T.clicks / T.holds : 0;
  const pBuy = T.impressions ? T.purchases / T.impressions : 0;
  const P = policy.test;

  const group = <K extends string>(key: (r: (typeof rows)[number]) => K) => {
    const g = new Map<K, typeof rows>();
    for (const r of rows) { const k = key(r); g.set(k, [...(g.get(k) ?? []), r]); }
    return g;
  };
  const hooks = [...group((r) => r.ad.hookId)].map(([id, rs]) => {
    const h = hookById.get(id)!;
    return stat(id, h.text, policy.angleNames[h.angle], sum((r) => r.impressions, rs), sum((r) => r.views3s, rs), pHook, P.prior.hook, P.minHookImpressions, sum((r) => r.purchases, rs), sum((r) => r.spend, rs));
  }).sort(byScore);
  const meats = [...group((r) => r.ad.meatId)].map(([id, rs]) => {
    const m = plan.meats.find((x) => x.id === id)!;
    return stat(id, m.text, policy.meatNames[m.type], sum((r) => r.views3s, rs), sum((r) => r.holds, rs), pMeat, P.prior.meat, P.minMeatViews, sum((r) => r.purchases, rs), sum((r) => r.spend, rs));
  }).sort(byScore);
  const ctas = [...group((r) => r.ad.ctaId)].map(([id, rs]) => {
    const c = plan.ctas.find((x) => x.id === id)!;
    return stat(id, c.text, policy.ctaNames[c.type], sum((r) => r.holds, rs), sum((r) => r.clicks, rs), pCta, P.prior.cta, P.minCtaHolds, sum((r) => r.purchases, rs), sum((r) => r.spend, rs));
  }).sort(byScore);
  // the call to action is judged by what it sells when there are purchases: clicks that do not buy are not a win
  if (T.purchases >= P.minControlPurchases) {
    ctas.sort((a, b) => (b.enough ? 1 : 0) - (a.enough ? 1 : 0) || buyScore(b) - buyScore(a) || a.id.localeCompare(b.id));
  }
  function buyScore(s: ComponentStat) { return (s.purchases + P.prior.purchase * pBuy * (s.sample / Math.max(1, T.holds))) / (s.sample + P.prior.cta); }

  const angleMap = group((r) => hookById.get(r.ad.hookId)!.angle);
  const angles = [...angleMap].map(([angle, rs]) => {
    const n = sum((r) => r.impressions, rs);
    const h = sum((r) => r.views3s, rs);
    return { angle, name: policy.angleNames[angle], hooks: new Set(rs.map((r) => r.ad.hookId)).size, impressions: n, rate: n ? r4(h / n) : null, score: n ? r4((h + P.prior.hook * pHook) / (n + P.prior.hook)) : null };
  }).sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.angle.localeCompare(b.angle));
  const bestAngles = angles.filter((a) => a.impressions >= P.minHookImpressions).slice(0, policy.nextRound.bestAngles).map((a) => a.angle);

  const maxCpa = plan.maxCpa;
  const adRows = rows.map((r) => {
    const cpa = r.purchases > 0 ? r2(r.spend / r.purchases) : null;
    return { adId: r.adId, impressions: r.impressions, purchases: r.purchases, spend: r2(r.spend), cpa, profitable: maxCpa === null ? null : cpa === null ? (r.spend > maxCpa ? false : null) : cpa <= maxCpa, purchaseRate: r.impressions ? r4(r.purchases / r.impressions) : null };
  });

  const topHooks = hooks.filter((h) => h.enough).slice(0, P.topHooks);
  const bestMeat = meats.find((m) => m.enough) ?? null;
  const bestCta = ctas.find((c) => c.enough) ?? null;

  // ── control and challengers ──
  const rowOf = (id: string) => rows.find((r) => r.adId === id);
  let control: AdAnalysis["control"] = null;
  const prev = plan.control ? rowOf(plan.control.adId) : undefined;
  const buyers = rows.filter((r) => r.impressions >= P.minImpressionsPerAd && r.purchases >= P.minControlPurchases)
    .sort((a, b) => b.purchases / b.impressions - a.purchases / a.impressions || a.adId.localeCompare(b.adId));
  const describe = (r: (typeof rows)[number], why: string) => ({
    adId: r.adId, hookId: r.ad.hookId, meatId: r.ad.meatId, ctaId: r.ad.ctaId, why,
    purchaseRate: r.impressions ? r4(r.purchases / r.impressions) : null, hookRate: r.impressions ? r4(r.views3s / r.impressions) : null, cpa: r.purchases ? r2(r.spend / r.purchases) : null,
  });
  if (prev) control = describe(prev, "control de la ronda anterior");
  else if (buyers[0]) control = describe(buyers[0], `más compras por impresión con ≥ ${P.minControlPurchases} compras`);
  else if (topHooks[0] && bestMeat && bestCta) {
    const id = `${topHooks[0].id}-${bestMeat.id}-${bestCta.id}`;
    const r = rowOf(id);
    if (r) control = describe(r, "mejor gancho × mejor cuerpo × mejor llamada (aún sin compras suficientes)");
    else control = { adId: id, hookId: topHooks[0].id, meatId: bestMeat.id, ctaId: bestCta.id, why: "mejor gancho × mejor cuerpo × mejor llamada (combinación nueva)", purchaseRate: null, hookRate: null, cpa: null };
  }
  const challengers: AdAnalysis["challengers"] = [];
  let newControl = false;
  const ctrlRow = control ? rowOf(control.adId) : undefined;
  if (ctrlRow) {
    const byBuy = ctrlRow.purchases >= P.minControlPurchases;
    for (const r of rows) {
      if (!r.ad.challenger || r.adId === ctrlRow.adId || r.impressions < P.minImpressionsPerAd) continue;
      const z = byBuy ? zTest(r.purchases, r.impressions, ctrlRow.purchases, ctrlRow.impressions) : zTest(r.views3s, r.impressions, ctrlRow.views3s, ctrlRow.impressions);
      challengers.push({ adId: r.adId, metric: byBuy ? "COMPRA" : "GANCHO", rate: r4(byBuy ? r.purchases / r.impressions : r.views3s / r.impressions), controlRate: r4(byBuy ? ctrlRow.purchases / ctrlRow.impressions : ctrlRow.views3s / ctrlRow.impressions), z: r2(z), beats: z >= P.z });
    }
    challengers.sort((a, b) => b.z - a.z || a.adId.localeCompare(b.adId));
    const winner = challengers.find((c) => c.beats && c.metric === "COMPRA");
    if (winner && plan.control) {
      const r = rowOf(winner.adId)!;
      control = describe(r, `supera al control anterior (${plan.control.adId}) en compras por impresión (z = ${winner.z})`);
      newControl = true;
    }
  }

  const lessons: string[] = [];
  if (angles[0] && angles[0].impressions >= P.minHookImpressions) lessons.push(`El ángulo que más para el scroll: ${angles[0].name} (${pct(angles[0].rate ?? 0)} de vistas de 3 s frente a ${pct(pHook)} de media).`);
  if (topHooks[0]) lessons.push(`Mejor gancho: ${topHooks[0].id} «${topHooks[0].label}» (${pct(topHooks[0].rate ?? 0)}).`);
  if (bestMeat) lessons.push(`El cuerpo que retiene: ${bestMeat.kind} (${pct(bestMeat.rate ?? 0)} siguen viendo tras el gancho).`);
  if (bestCta) lessons.push(`La llamada que convierte: ${bestCta.kind}${bestCta.cpa !== null ? ` (coste por compra ${money(bestCta.cpa, plan.currency)})` : ""}.`);
  if (maxCpa !== null) {
    const ok = adRows.filter((a) => a.profitable).length;
    lessons.push(`${ok} de ${adRows.length} anuncios consiguen clientes por debajo de ${money(maxCpa, plan.currency)} (el beneficio por unidad antes de publicidad): ${ok ? "esos escalan" : "ninguno escala todavía"}.`);
  }
  const short = hooks.filter((h) => !h.enough).length;
  if (short) lessons.push(`${short} ganchos aún no tienen ${fmtInt(P.minHookImpressions)} impresiones: no se juzgan.`);
  lessons.push("Correlación medida en esta ronda, no ley: cada ronda se vuelve a probar contra el control.");

  const verdict = !rows.length ? "Sin resultados que casen con los anuncios de la ronda (el nombre del anuncio debe llevar su código, p. ej. H07-M2-C1)."
    : newControl ? `Nuevo control: ${control!.adId}. La siguiente ronda intenta batirlo.`
    : control ? `Control: ${control.adId} (${control.why}). ${topHooks.length} ganchos ganadores, cuerpo ${bestMeat?.id ?? "—"}, llamada ${bestCta?.id ?? "—"}.`
    : "Aún no hay datos suficientes para elegir ganadores: deja correr los anuncios.";

  return {
    policyVersion: policy.version, round: plan.round, matched: rows.length, unknown,
    totals: { ...T, spend: r2(T.spend), hookRate: T.impressions ? r4(pHook) : null, holdRate: T.views3s ? r4(pMeat) : null, ctr: T.impressions ? r4(T.clicks / T.impressions) : null, cpa: T.purchases ? r2(T.spend / T.purchases) : null },
    hooks, topHooks, meats, bestMeat, ctas, bestCta, angles, bestAngles, ads: adRows, control, challengers, newControl, verdict, lessons,
  };
}

/** The next round: the top hooks with a different background and new hooks from the winning angles, all with the control's body and call. */
export function nextAdRound(input: AdBrainInput, plan: AdRoundPlan, analysis: AdAnalysis, policy: AdBrainPolicy = AD_BRAIN_POLICY): AdRoundPlan {
  const notes: string[] = [];
  if (!analysis.control) throw new Error("Sin control todavía: hacen falta resultados suficientes de la ronda antes de preparar la siguiente.");
  const meatId = analysis.bestMeat?.id ?? analysis.control.meatId;
  const ctaId = analysis.bestCta?.id ?? analysis.control.ctaId;
  const meat = plan.meats.find((m) => m.id === meatId)!;
  const cta = plan.ctas.find((c) => c.id === ctaId)!;
  const hookById = new Map(plan.hooks.map((h) => [h.id, h]));
  const ctrlHook = hookById.get(analysis.control.hookId)!;
  const hooks: AdHook[] = [ctrlHook];
  // 1 · the top hooks again, with a different background (same words)
  for (const t of analysis.topHooks) {
    const h = hookById.get(t.id)!;
    const root = h.parentId ?? h.id;
    const tried = new Set(plan.hooks.filter((x) => (x.parentId ?? x.id) === root).map((x) => x.background));
    let n = 0;
    for (let b = 0; b < policy.nextRound.backgrounds.length && n < policy.nextRound.backgroundsPerHook; b++) {
      const bg = policy.nextRound.backgrounds[b]!;
      if (tried.has(bg)) continue;
      hooks.push({ id: `${root}-B${b + 1}`, angle: h.angle, text: h.text, background: bg, parentId: root, origin: "GANADOR" });
      n++;
    }
  }
  // 2 · new hooks, first from the winning angles
  const seen = new Set(plan.hooks.map((h) => h.text));
  const pool = hookPool(input, policy).filter((h) => !seen.has(h.text));
  const best = analysis.bestAngles;
  const ordered = [...pool.filter((h) => best.includes(h.angle)), ...pool.filter((h) => !best.includes(h.angle))];
  let next = Math.max(0, ...plan.hooks.filter((h) => !h.parentId).map((h) => Number(h.id.slice(1)))) + 1;
  const fresh = ordered.slice(0, policy.nextRound.newHooks);
  for (const h of fresh) hooks.push({ id: `H${pad(next++)}`, angle: h.angle, text: h.text, background: null, parentId: null, origin: "NUEVO" });
  if (fresh.length < policy.nextRound.newHooks) notes.push(`Solo quedan ${fresh.length} ganchos nuevos con los datos medidos (de ${policy.nextRound.newHooks}): un redactor puede escribir más de los ángulos ganadores (${best.map((a) => policy.angleNames[a]).join(", ") || "—"}).`);
  if (best.length) notes.push(`Los ganchos nuevos salen primero de los ángulos que ganaron: ${best.map((a) => policy.angleNames[a]).join(" y ")}.`);
  const ctrlId = analysis.control.adId;
  const ads: AdVariant[] = [{ id: ctrlId, hookId: analysis.control.hookId, meatId: analysis.control.meatId, ctaId: analysis.control.ctaId, challenger: false }];
  for (const h of hooks.slice(1)) {
    const id = `${h.id}-${meat.id}-${cta.id}`;
    if (id !== ctrlId) ads.push({ id, hookId: h.id, meatId: meat.id, ctaId: cta.id, challenger: true });
  }
  const meats = [...new Map([analysis.control.meatId, meat.id].map((id) => [id, plan.meats.find((m) => m.id === id)!])).values()];
  const ctas = [...new Map([analysis.control.ctaId, cta.id].map((id) => [id, plan.ctas.find((c) => c.id === id)!])).values()];
  return {
    policyVersion: policy.version, round: plan.round + 1, productId: plan.productId, product: plan.product, currency: plan.currency,
    hooks, meats, ctas, ads,
    control: { adId: ctrlId, hookId: analysis.control.hookId, meatId: analysis.control.meatId, ctaId: analysis.control.ctaId },
    formula: `control ${ctrlId} frente a ${ads.length - 1} retadores (${hooks.filter((h) => h.origin === "GANADOR").length} ganchos ganadores con otro fondo + ${fresh.length} nuevos) con el cuerpo ${meat.id} y la llamada ${cta.id}`,
    production: { ...production(hooks.slice(1), [], [], ads.length, policy), brief: [
      `Se graban ${hooks.length - 1} ganchos: los ganadores con el mismo texto y otro fondo, y los nuevos. Cuerpo ${meat.id} y llamada ${cta.id} ya están grabados.`,
      "El control sigue corriendo con el mismo presupuesto por anuncio que cada retador: así se comparan en igualdad.",
      "Un retador solo sustituye al control si lo supera en compras por impresión con significación (z ≥ 1,96).",
    ] },
    budget: budget(ads.length, policy), maxCpa: plan.maxCpa, notes,
  };
}

/** The ad code inside an ad name (Meta and TikTok keep the name the editor gave it). */
export function adIdOf(name: string): string | null {
  const m = /(H\d{2,3}(?:-B\d)?)-(M\d)-(C\d)/i.exec(name);
  return m ? `${m[1]!.toUpperCase()}-${m[2]!.toUpperCase()}-${m[3]!.toUpperCase()}` : null;
}

/** Column aliases of the Meta Ads Manager and TikTok Ads Manager exports (lowercase, letters and digits only). */
export const AD_RESULT_COLUMNS: Record<keyof AdResult, string[]> = {
  adId: ["adname", "nombredelanuncio", "anuncio", "ad", "adid", "codigo"],
  impressions: ["impressions", "impresiones"],
  views3s: ["3secondvideoplays", "videoplays3s", "2secondvideoviews", "reproduccionesdevideode3segundos", "videoviews", "vistas3s", "views3s"],
  holds: ["thruplays", "videowatchesat75", "videoviewsat75", "6secondvideoviews", "15secondvideoviews", "reproduccionescompletas", "holds"],
  clicks: ["linkclicks", "clicksdestination", "clicsenelenlace", "clicks", "clics"],
  purchases: ["purchases", "compras", "conversions", "conversiones", "results", "resultados"],
  spend: ["amountspentusd", "amountspent", "importegastado", "importegastadousd", "cost", "coste", "spend", "gasto"],
};

/** Map parsed CSV rows (header → cell) to results; a row without an ad code or impressions is reported, never guessed. */
export function adResultsFromRows(rows: Array<Record<string, string>>, parseNumber: (s: string) => number | null): { results: AdResult[]; errors: string[] } {
  const norm = (h: string) => h.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
  const errors: string[] = [];
  const results: AdResult[] = [];
  rows.forEach((row, i) => {
    const cells = new Map(Object.entries(row).map(([h, v]) => [norm(h), v]));
    const get = (k: keyof AdResult) => { for (const a of AD_RESULT_COLUMNS[k]) if (cells.has(a)) return cells.get(a)!; return null; };
    const name = get("adId");
    const id = name ? adIdOf(name) : null;
    if (!id) { errors.push(`Fila ${i + 2}: el nombre del anuncio no lleva su código (p. ej. H07-M2-C1).`); return; }
    const n = (k: keyof AdResult) => { const v = get(k); if (v === null || v.trim() === "") return 0; return parseNumber(v); };
    const vals = { impressions: n("impressions"), views3s: n("views3s"), holds: n("holds"), clicks: n("clicks"), purchases: n("purchases"), spend: n("spend") };
    const bad = Object.entries(vals).filter(([, v]) => v === null || v < 0).map(([k]) => k);
    if (bad.length) { errors.push(`Fila ${i + 2} (${id}): valores no válidos en ${bad.join(", ")}.`); return; }
    if (!vals.impressions) { errors.push(`Fila ${i + 2} (${id}): sin impresiones.`); return; }
    results.push({ adId: id, ...(vals as Record<Exclude<keyof AdResult, "adId">, number>) });
  });
  return { results, errors };
}

/**
 * Demonstration results for SANDBOX only (never in LIVE): fixed arithmetic on the ad's code, no randomness.
 * Hook rate varies by hook (a few clearly better), body and call to action have fixed rates; purchases follow
 * clicks. Same plan → same results. They show the method, not how real ads behave.
 */
export function sandboxAdResults(plan: AdRoundPlan, impressionsPerAd = 1200): AdResult[] {
  const h32 = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; };
  const meatHold: Record<MeatType, number> = { TEACHING: 0.34, BELIEF_BREAKING: 0.27, DEMONSTRATION: 0.44 };
  const ctaClick: Record<CtaType, number> = { DIRECT: 0.05, OFFER: 0.075, RISK_REVERSAL: 0.06 };
  const hookById = new Map(plan.hooks.map((h) => [h.id, h]));
  return plan.ads.map((a) => {
    const hook = hookById.get(a.hookId)!;
    const root = hook.parentId ?? hook.id;
    const base = 0.16 + 0.14 * h32(root) + (hook.background ? 0.015 * (Number(hook.id.slice(-1)) || 1) : 0);
    const meat = plan.meats.find((m) => m.id === a.meatId)!;
    const cta = plan.ctas.find((c) => c.id === a.ctaId)!;
    const views3s = Math.round(impressionsPerAd * base);
    const holds = Math.round(views3s * meatHold[meat.type]);
    const clicks = Math.round(holds * ctaClick[cta.type] * 4);
    const purchases = Math.floor(clicks * (0.06 + 0.06 * h32(`${root}·buy`)));
    return { adId: a.id, impressions: impressionsPerAd, views3s, holds, clicks, purchases, spend: Math.round(impressionsPerAd * 10) / 1000 };
  });
}
