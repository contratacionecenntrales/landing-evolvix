/**
 * F17 · Plataforma y Resultados (policy `evolvix-winners-2026.12`).
 *
 * Two specialists of the new department, both pure (facts in, report out; same facts, same report):
 * - **Analista Top 5** (`dailyTopPicks`): every day, the pipeline is stressed by the portfolio engine (7 scenarios,
 *   breaking points) and only the products that clear every gate with a margin get in — Gatekeeper PASS with a score
 *   above the line, survive the stress scenarios, beatable competition (M02), real cushion on price and cost, complete
 *   data, no open Amazon Retail / undercut alert. They are ranked and the best 5 (at most 2 per category, so the list
 *   is not one bet) are the day's picks, each with its evidence, its confidence and what could make it fail. If fewer
 *   than 5 qualify the list is shorter: it is never filled with weak products.
 * - **Arquitecto de marcas** (`brandArchitecture`): the qualified winners (and the products already approved or launched)
 *   are grouped by sector (category) and sub-niche (the strongest shared term of their names); a sector with enough
 *   strong products becomes a brand proposal: hero product, sub-niches, price band, markets, shared strengths, gaps to
 *   expand (sub-niches with one product, markets not covered) and the steps only a person can take (trademark search
 *   and registration, Brand Registry, GS1). The others stay "en observación" with what they lack.
 *
 * No list can guarantee success: these are the products with the strongest evidence and the widest safety margins,
 * and every pick says how confident it is and where it would break.
 */
import type { PortfolioEntry } from "@evolvix/gatekeeper";

export const WINNERS_POLICY = {
  version: "evolvix-winners-2026.12",
  picksPerDay: 5,
  maxPerCategory: 2,
  gates: {
    /** Gatekeeper PASS (≥ 70) with a margin over the line. */
    minScore: 72,
    /** Share of the 7 stress scenarios it survives (5/7). */
    minRobustness: 0.71,
    /** Price cut it can take before margin or ROI break (fraction). */
    minPriceCushion: 0.12,
    /** Supplier cost increase it can take before a knockout (fraction). */
    minCostCushion: 0.2,
    /** M02 competition sub-score: the first page can be beaten. */
    minCompetition: 0.5,
    /** Open alerts that rule a product out today. */
    blockingAlerts: ["AMAZON_RETAIL_ENTERED", "UNDERCUT"] as readonly string[],
    /** Stages that are not candidates (decided against or archived). */
    excludedStages: ["REJECTED", "ARCHIVED"] as readonly string[],
  },
  /**
   * Learning from real launches (F17·E2): when ≥ minMature launches show the forecasts were optimistic, a pick must still clear the
   * Gatekeeper's margin and ROI knockouts with that bias taken off, and keep the minimum price cushion from the realistic price.
   * Only an optimistic bias counts: a prudent forecast never loosens the gates.
   */
  learning: { minMature: 5 },
  /** Ranking of the qualified ones (sums to 1). */
  weights: { portfolio: 0.45, competition: 0.25, demand: 0.15, differentiation: 0.15 },
  confidence: {
    /** ALTA: survives every scenario, score ≥ 80 and ≥ 20 % price cushion; otherwise MEDIA (it already cleared the gates). */
    high: { minScore: 80, minRobustness: 1, minPriceCushion: 0.2 },
  },
  brands: {
    /** Strong products a sector needs to become a brand (qualified winners + approved/launched). */
    minProducts: 2,
    minAvgScore: 72,
    /** Words that never name a sub-niche. */
    stopwords: [
      "with", "for", "and", "the", "pack", "set", "pcs", "piece", "pieces", "size", "large", "small", "mini", "new", "premium",
      "para", "con", "de", "del", "los", "las", "una", "unos", "e2e", "demo", "sandbox", "test",
    ] as readonly string[],
    /** Category → sector shown to the CEO (anything else keeps its own category). */
    sectors: {
      "pet supplies": "Mascotas", pets: "Mascotas", "pet": "Mascotas",
      kitchen: "Cocina", "home & kitchen": "Hogar y cocina", "kitchen & dining": "Cocina", home: "Hogar",
      "health & household": "Salud", health: "Salud", beauty: "Belleza", "beauty & personal care": "Belleza",
      "sports & outdoors": "Deporte y aire libre", sports: "Deporte", electronics: "Electrónica", "baby": "Bebé",
      "tools & home improvement": "Bricolaje", garden: "Jardín", "patio, lawn & garden": "Jardín", toys: "Juguetes",
      "office products": "Oficina", automotive: "Motor",
    } as Readonly<Record<string, string>>,
  },
} as const;
type Widen<T> = T extends string ? string : T extends number ? number : T extends readonly unknown[] ? T : T extends object ? { readonly [K in keyof T]: Widen<T[K]> } : T;
export type WinnersPolicy = Widen<typeof WINNERS_POLICY>;

const METRIC_LABEL: Record<string, string> = {
  M01_DEMAND: "demanda", M02_COMPETITION: "competencia batible", M03_UNIT_ECONOMICS: "márgenes", M04_SEASONALITY: "estabilidad todo el año",
  M05_VIRALITY: "potencial viral", M06_LOGISTICS: "logística sencilla", M07_LEGAL_COMPLIANCE: "riesgo legal bajo", M08_DIFFERENTIATION: "diferenciación",
  M09_ACQUISITION_COST: "coste de adquisición", M10_PRICE_ELASTICITY: "margen de precio", M11_CROSS_MARKET: "varios mercados", M12_LEAD_TIME: "plazo corto",
};
export const metricLabel = (id: string) => METRIC_LABEL[id] ?? id;

export interface WinnerProductFact {
  productId: string;
  stage: string;
  /** Kinds of the alerts open on this product. */
  openAlerts: string[];
}

export interface TopPick {
  rank: number;
  productId: string;
  name: string;
  category: string;
  marketplace: string;
  currency: string;
  pickScore: number;
  confidence: "ALTA" | "MEDIA";
  totalScore: number;
  robustness: number;
  priceCushion: number;
  costCushion: number;
  competition: number;
  netMargin: number;
  roi: number;
  sellingPrice: number;
  markets: number;
  /** Why it is in the list (numbers a person can check). */
  evidence: string[];
  /** What could make it fail. */
  risks: string[];
}

/** Forecast bias of real launches (last calibration): actual − predicted; price is relative, margin and ROI are absolute fractions. */
export interface ForecastLearning {
  calibrationId: string;
  mature: number;
  bias: { netMargin: number | null; roi: number | null; price: number | null };
  /** Knockouts of the Gatekeeper policy in force. */
  minNetMargin: number;
  minRoi: number;
}

export interface LearningAdjustment {
  applied: boolean;
  mature: number;
  /** What is taken off each pick (≥ 0). */
  haircut: { netMargin: number; roi: number; price: number };
  note: string;
}

export interface TopPicksReport {
  policyVersion: string;
  date: string;
  picks: TopPick[];
  /** How many products each gate left out (the first gate each one failed). */
  excluded: Array<{ gate: string; count: number }>;
  qualified: number;
  evaluated: number;
  /** Set when fewer than `picksPerDay` qualify: the list is not filled with weak products. */
  shortfall: string | null;
  /** F17·E2: the bias of real launches applied to the gates (absent in reports older than it). */
  learning?: LearningAdjustment;
  /** Every evaluated product and the first gate it failed (null = clears every gate). The delegated CEO approves only nulls. */
  screened?: Array<{ productId: string; gate: string | null }>;
}

const pct = (x: number) => `${(x * 100).toFixed(0)} %`;
const round = (x: number, d = 3) => Math.round(x * 10 ** d) / 10 ** d;

type Gate = { key: string; label: string; ok: (e: PortfolioEntry, f: WinnerProductFact | undefined) => boolean };

const pp = (x: number) => `${(x * 100).toFixed(1).replace(".", ",")} pp`;

/** The haircut real launches ask for: only optimistic biases (actual below forecast) count, and only with enough mature launches. */
export function learningAdjustment(l: ForecastLearning | null | undefined, policy: WinnersPolicy = WINNERS_POLICY): LearningAdjustment {
  const none = { netMargin: 0, roi: 0, price: 0 };
  if (!l) return { applied: false, mature: 0, haircut: none, note: "Sin lanzamientos reales calibrados: los filtros usan la previsión tal cual." };
  if (l.mature < policy.learning.minMature) return { applied: false, mature: l.mature, haircut: none, note: `Solo ${l.mature} lanzamiento(s) maduro(s) (hacen falta ${policy.learning.minMature}): los filtros usan la previsión tal cual.` };
  const off = (b: number | null) => (b !== null && b < 0 ? -b : 0);
  const haircut = { netMargin: off(l.bias.netMargin), roi: off(l.bias.roi), price: Math.min(0.9, off(l.bias.price)) };
  const parts = [haircut.netMargin && `margen −${pp(haircut.netMargin)}`, haircut.roi && `ROI −${pp(haircut.roi)}`, haircut.price && `precio −${pct(haircut.price)}`].filter(Boolean);
  return {
    applied: parts.length > 0, mature: l.mature, haircut,
    note: parts.length ? `Aprendido de ${l.mature} lanzamientos reales: la previsión fue optimista (${parts.join(", ")}); cada elegido debe aguantarlo.` : `${l.mature} lanzamientos reales: la previsión no fue optimista, los filtros no cambian.`,
  };
}

/** Price cut a pick can still take from the realistic price (forecast price × (1 − haircut)). */
const realisticCushion = (cushion: number, haircut: number) => 1 - (1 - cushion) / (1 - haircut);

function gates(p: WinnersPolicy, learn?: { adj: LearningAdjustment; minNetMargin: number; minRoi: number }): Gate[] {
  const g = p.gates;
  const learned: Gate[] = learn?.adj.applied ? [{
    key: "learning",
    label: "No aguanta el sesgo de los lanzamientos reales",
    ok: (e) => e.base.netMargin - learn.adj.haircut.netMargin >= learn.minNetMargin && e.base.roi - learn.adj.haircut.roi >= learn.minRoi
      && realisticCushion(e.breakingPoints.maxPriceDrop, learn.adj.haircut.price) >= g.minPriceCushion,
  }] : [];
  return [
    { key: "stage", label: "Descartado o archivado", ok: (_e, f) => !f || !g.excludedStages.includes(f.stage) },
    { key: "duplicate", label: "Duplicado de otro candidato", ok: (e) => !e.duplicateOf },
    { key: "verdict", label: "Sin PASS del Gatekeeper (knockout, flags o datos)", ok: (e) => e.base.verdict === "PASS" && e.base.knockouts.length === 0 && e.base.dataComplete },
    { key: "score", label: `Puntuación por debajo de ${g.minScore}`, ok: (e) => e.base.totalScore >= g.minScore },
    { key: "robustness", label: `Aguanta menos del ${pct(g.minRobustness)} de los escenarios de estrés`, ok: (e) => e.robustness >= g.minRobustness },
    { key: "cushion", label: `Colchón de precio < ${pct(g.minPriceCushion)} o de coste < ${pct(g.minCostCushion)}`, ok: (e) => e.breakingPoints.maxPriceDrop >= g.minPriceCushion && e.breakingPoints.maxCostIncrease >= g.minCostCushion },
    { key: "competition", label: "Competencia difícil de batir (M02)", ok: (e) => (e.metricScores.M02_COMPETITION ?? 0) >= g.minCompetition },
    { key: "alerts", label: "Alerta abierta: Amazon Retail o precio por debajo", ok: (_e, f) => !f || !f.openAlerts.some((a) => g.blockingAlerts.includes(a)) },
    ...learned,
  ];
}

/** The day's picks. `entries` are a pipeline round of `evaluatePortfolio` (candidate id = product id). */
export function dailyTopPicks(
  entries: readonly PortfolioEntry[], facts: readonly WinnerProductFact[], date: string, policy: WinnersPolicy = WINNERS_POLICY, learning: ForecastLearning | null = null,
): TopPicksReport & { qualifiedEntries: PortfolioEntry[] } {
  const byId = new Map(facts.map((f) => [f.productId, f]));
  const adj = learningAdjustment(learning, policy);
  const gs = gates(policy, learning ? { adj, minNetMargin: learning.minNetMargin, minRoi: learning.minRoi } : undefined);
  const excluded = new Map<string, number>();
  const qualified: PortfolioEntry[] = [];
  const gateOf = new Map<string, string | null>();
  for (const e of entries) {
    const failed = gs.find((g) => !g.ok(e, byId.get(e.candidateId)));
    gateOf.set(e.candidateId, failed?.label ?? null);
    if (failed) excluded.set(failed.label, (excluded.get(failed.label) ?? 0) + 1);
    else qualified.push(e);
  }
  const w = policy.weights;
  const score = (e: PortfolioEntry) => w.portfolio * e.portfolioScore + w.competition * (e.metricScores.M02_COMPETITION ?? 0)
    + w.demand * (e.metricScores.M01_DEMAND ?? 0) + w.differentiation * (e.metricScores.M08_DIFFERENTIATION ?? 0);
  const sorted = [...qualified].sort((a, b) => score(b) - score(a) || b.base.totalScore - a.base.totalScore || a.candidateId.localeCompare(b.candidateId));
  // the same product entered twice (two niches, two evaluations with different inputs): only the best one counts
  const seen = new Set<string>();
  const dupLabel = gs.find((g) => g.key === "duplicate")!.label;
  const ranked = sorted.filter((e) => {
    const k = e.name.trim().toLowerCase().replace(/\s+/g, " ");
    if (!seen.has(k)) return seen.add(k), true;
    excluded.set(dupLabel, (excluded.get(dupLabel) ?? 0) + 1);
    gateOf.set(e.candidateId, dupLabel);
    return false;
  });
  qualified.splice(0, qualified.length, ...qualified.filter((e) => ranked.includes(e)));

  const perCategory = new Map<string, number>();
  const picks: TopPick[] = [];
  let diversified = 0;
  for (const e of ranked) {
    if (picks.length >= policy.picksPerDay) break;
    const cat = e.category.trim().toLowerCase();
    if ((perCategory.get(cat) ?? 0) >= policy.maxPerCategory) { diversified++; continue; }
    perCategory.set(cat, (perCategory.get(cat) ?? 0) + 1);
    const bp = e.breakingPoints;
    const hi = policy.confidence.high;
    const confidence = e.base.totalScore >= hi.minScore && e.robustness >= hi.minRobustness && bp.maxPriceDrop >= hi.minPriceCushion ? "ALTA" : "MEDIA";
    const strengths = (Object.entries(e.metricScores) as Array<[string, number]>).filter(([, v]) => v >= 0.8).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 3).map(([k]) => metricLabel(k));
    const broken = e.scenarios.filter((s) => !s.passesEconomics).map((s) => s.label);
    picks.push({
      rank: picks.length + 1, productId: e.candidateId, name: e.name, category: e.category, marketplace: e.primaryMarketplace, currency: e.currency,
      pickScore: round(score(e)), confidence, totalScore: round(e.base.totalScore, 1), robustness: round(e.robustness), priceCushion: round(bp.maxPriceDrop),
      costCushion: round(bp.maxCostIncrease), competition: round(e.metricScores.M02_COMPETITION ?? 0), netMargin: round(e.base.netMargin), roi: round(e.base.roi),
      sellingPrice: round(e.base.sellingPrice, 2), markets: e.base.viableMarkets,
      evidence: [
        `Gatekeeper PASS ${e.base.totalScore.toFixed(1)}/100 sin knockouts ni datos que falten.`,
        `Aguanta ${Math.round(e.robustness * e.scenarios.length)}/${e.scenarios.length} escenarios de estrés (guerra de precios, costes, flete, aranceles, divisa, devoluciones).`,
        `Margen neto ${pct(e.base.netMargin)} y ROI ${pct(e.base.roi)}; soporta una bajada de precio del ${pct(bp.maxPriceDrop)}${bp.maxPriceDropCapped ? " o más" : ""} y una subida de coste del ${pct(bp.maxCostIncrease)}${bp.maxCostIncreaseCapped ? " o más" : ""}.`,
        `Competencia batible: M02 ${pct(e.metricScores.M02_COMPETITION ?? 0)}${strengths.length ? ` · puntos fuertes: ${strengths.join(", ")}` : ""}.`,
        `${e.base.viableMarkets} de ${e.base.markets} mercado(s) viables.`,
        ...(adj.applied ? [`Aguanta el sesgo de ${adj.mature} lanzamientos reales: margen ${pct(e.base.netMargin - adj.haircut.netMargin)}, ROI ${pct(e.base.roi - adj.haircut.roi)} y colchón de precio ${pct(realisticCushion(bp.maxPriceDrop, adj.haircut.price))} desde el precio realista.`] : []),
      ],
      risks: [
        `Punto más débil: ${metricLabel(e.weakestMetric)} (${pct(e.metricScores[e.weakestMetric] ?? 0)}).`,
        ...(broken.length ? [`Rompe en: ${broken.join(", ")}.`] : []),
        ...(bp.minViablePrice !== null ? [`Por debajo de ${bp.minViablePrice.toFixed(2)} ${e.currency} deja de ser rentable.`] : []),
        "La previsión se basa en datos de mercado de hoy: vigilar Amazon Retail, la Buy Box y el coste real del primer lote.",
      ],
    });
  }
  const shortfall = picks.length < policy.picksPerDay
    ? `Solo ${picks.length} producto(s) superan todos los filtros hoy${diversified ? ` (y ${diversified} más de categorías ya cubiertas)` : ""}: no se rellena con productos flojos. Más nichos con Xray y evaluación = más candidatos.`
    : null;
  return {
    policyVersion: policy.version, date, picks, qualified: qualified.length, evaluated: entries.length, shortfall, qualifiedEntries: qualified, learning: adj,
    screened: [...gateOf.entries()].map(([productId, gate]) => ({ productId, gate })).sort((a, b) => a.productId.localeCompare(b.productId)),
    excluded: [...excluded.entries()].map(([gate, count]) => ({ gate, count })).sort((a, b) => b.count - a.count || a.gate.localeCompare(b.gate)),
  };
}

// ─────────────────────────────── brand architect ───────────────────────────────

export interface BrandProductInput {
  productId: string;
  name: string;
  category: string;
  totalScore: number;
  sellingPrice: number;
  currency: string;
  marketplaces: string[];
  metricScores: Partial<Record<string, number>>;
  /** Why it is in the brand pool: a qualified winner today, or already approved / launched. */
  source: "WINNER" | "APPROVED";
}

export interface SubNiche { key: string; label: string; productIds: string[]; products: string[] }

export interface BrandProposal {
  codename: string;
  sector: string;
  status: "PROPUESTA" | "EN_OBSERVACION";
  strength: number;
  avgScore: number;
  hero: { productId: string; name: string; totalScore: number } | null;
  products: Array<{ productId: string; name: string; totalScore: number; source: BrandProductInput["source"]; subNiche: string }>;
  subNiches: SubNiche[];
  priceBand: { min: number; max: number; currency: string } | null;
  marketplaces: string[];
  /** What the products share (metrics ≥ 0.75 on average): the brand's positioning. */
  positioning: string[];
  /** Where to grow: sub-niches with one product, markets not covered. */
  gaps: string[];
  /** Missions the swarm can run to fill the gaps. */
  missionThemes: string[];
  /** Steps only a person can take. */
  humanSteps: string[];
  /** Why it is still under observation (EN_OBSERVACION). */
  missing: string[];
}

const CORE_MARKETS = ["AMAZON_US", "AMAZON_DE", "AMAZON_UK", "TIKTOK_US"];

export function sectorOf(category: string, policy: WinnersPolicy = WINNERS_POLICY): string {
  // the top level of the marketplace path decides ("Home & Kitchen > Food Storage" → "home & kitchen")
  const top = category.split(">")[0]!.trim();
  return policy.brands.sectors[top.toLowerCase()] ?? (top ? top[0]!.toUpperCase() + top.slice(1) : "Sin categoría");
}

function terms(name: string, stop: readonly string[]): string[] {
  return [...new Set(name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\(.*?\)/g, " ").split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 4 && !/^\d+$/.test(t) && !stop.includes(t)))];
}

const codename = (sector: string) => `EVX-${sector.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z]/g, "").toUpperCase().slice(0, 4) || "GEN"}`;

/** Brand proposals by sector, with sub-niches. Pure. */
export function brandArchitecture(products: readonly BrandProductInput[], policy: WinnersPolicy = WINNERS_POLICY): BrandProposal[] {
  // one entry per product (a winner today beats an approved duplicate)
  const unique = new Map<string, BrandProductInput>();
  for (const p of [...products].sort((a, b) => (a.source === b.source ? 0 : a.source === "WINNER" ? -1 : 1))) if (!unique.has(p.productId)) unique.set(p.productId, p);
  const bySector = new Map<string, BrandProductInput[]>();
  for (const p of unique.values()) {
    const s = sectorOf(p.category, policy);
    bySector.set(s, [...(bySector.get(s) ?? []), p]);
  }
  const stop = policy.brands.stopwords;
  const out: BrandProposal[] = [];
  for (const [sector, list] of bySector) {
    // sub-niche = the term of its name most shared inside the sector (ties alphabetical)
    const freq = new Map<string, number>();
    for (const p of list) for (const t of terms(p.name, stop)) freq.set(t, (freq.get(t) ?? 0) + 1);
    const nicheOf = (p: BrandProductInput) => terms(p.name, stop).sort((a, b) => (freq.get(b)! - freq.get(a)!) || a.localeCompare(b))[0] ?? "general";
    const sorted = [...list].sort((a, b) => b.totalScore - a.totalScore || a.productId.localeCompare(b.productId));
    const subMap = new Map<string, BrandProductInput[]>();
    for (const p of sorted) { const k = nicheOf(p); subMap.set(k, [...(subMap.get(k) ?? []), p]); }
    const subNiches: SubNiche[] = [...subMap.entries()].map(([k, ps]) => ({ key: k, label: k[0]!.toUpperCase() + k.slice(1), productIds: ps.map((p) => p.productId), products: ps.map((p) => p.name) }))
      .sort((a, b) => b.productIds.length - a.productIds.length || a.key.localeCompare(b.key));
    const avgScore = list.reduce((s, p) => s + p.totalScore, 0) / list.length;
    const marketplaces = [...new Set(list.flatMap((p) => p.marketplaces))].sort();
    const currencies = new Set(list.map((p) => p.currency));
    const priceBand = currencies.size === 1 ? { min: Math.min(...list.map((p) => p.sellingPrice)), max: Math.max(...list.map((p) => p.sellingPrice)), currency: list[0]!.currency } : null;
    const metricIds = [...new Set(list.flatMap((p) => Object.keys(p.metricScores)))].sort();
    const positioning = metricIds.map((m) => [m, list.reduce((s, p) => s + (p.metricScores[m] ?? 0), 0) / list.length] as const)
      .filter(([, v]) => v >= 0.75).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 4).map(([m]) => metricLabel(m));
    const missing: string[] = [];
    if (list.length < policy.brands.minProducts) missing.push(`${list.length} producto(s) fuerte(s); una marca necesita al menos ${policy.brands.minProducts}.`);
    if (avgScore < policy.brands.minAvgScore) missing.push(`Puntuación media ${avgScore.toFixed(1)} < ${policy.brands.minAvgScore}.`);
    const status = missing.length ? "EN_OBSERVACION" : "PROPUESTA";
    const gaps = [
      ...subNiches.filter((s) => s.productIds.length === 1 && list.length > 1).map((s) => `Sub-nicho «${s.label}» con un solo producto: ampliar con 1-2 variantes o complementos.`),
      ...CORE_MARKETS.filter((m) => !marketplaces.includes(m)).map((m) => `Sin presencia evaluada en ${m}.`),
    ];
    const missionThemes = subNiches.slice(0, 3).map((s) => `Investiga el nicho de ${s.key} (${sector.toLowerCase()}) en USA y Europa`);
    const hero = sorted[0] ? { productId: sorted[0].productId, name: sorted[0].name, totalScore: sorted[0].totalScore } : null;
    const winners = list.filter((p) => p.source === "WINNER").length;
    const strength = round(Math.min(1, (avgScore / 100) * 0.6 + Math.min(1, list.length / 5) * 0.25 + (winners / list.length) * 0.15));
    out.push({
      codename: codename(sector), sector, status, strength, avgScore: round(avgScore, 1), hero,
      products: sorted.map((p) => ({ productId: p.productId, name: p.name, totalScore: round(p.totalScore, 1), source: p.source, subNiche: nicheOf(p) })),
      subNiches, priceBand, marketplaces, positioning, gaps, missionThemes, missing,
      humanSteps: status === "PROPUESTA" ? [
        "Elegir el nombre comercial y buscarlo en EUIPO, USPTO y OEPM (el código EVX-… es provisional).",
        "Registrar la marca en los mercados donde se venda (UE/EE. UU./UK) y activar Amazon Brand Registry.",
        "Comprar los códigos GS1 (EAN/UPC) y unificar el diseño del packaging de la línea.",
      ] : [],
    });
  }
  return out.sort((a, b) => (a.status === b.status ? 0 : a.status === "PROPUESTA" ? -1 : 1) || b.strength - a.strength || a.sector.localeCompare(b.sector));
}

/** The lines of the daily report (Configuración, webhook in LIVE). */
export function winnersLines(r: TopPicksReport, brands: readonly BrandProposal[]): string[] {
  const lines = [`Top ${r.picks.length} de ${r.date} (${r.qualified} de ${r.evaluated} productos superan todos los filtros):`];
  for (const p of r.picks) lines.push(`${p.rank}. ${p.name} — ${p.totalScore}/100 · confianza ${p.confidence} · aguanta ${pct(p.robustness)} del estrés · colchón de precio ${pct(p.priceCushion)}`);
  if (r.shortfall) lines.push(r.shortfall);
  if (r.learning?.applied) lines.push(r.learning.note);
  const proposed = brands.filter((b) => b.status === "PROPUESTA");
  if (proposed.length) lines.push(`Marcas propuestas: ${proposed.map((b) => `${b.codename} (${b.sector}, ${b.products.length} productos)`).join(" · ")}`);
  return lines;
}
