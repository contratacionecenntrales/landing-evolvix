/**
 * Informe del nicho (política `evolvix-dossier-2026.12`).
 *
 * The CEO (2026-12-11): «informes con fotos y informes avanzados de por qué sí este nicho y sus sub-nichos creados». The dossier
 * puts in one printable page what the Director's choice rests on: the product and its photos, why this niche (each of the 12 metrics
 * for or against, with its explanation), the market in numbers (Xray of the niche), the competitors with their photos, the opening
 * the reviews leave, the numbers pushed by the risk control, the brands and sub-niches the Brand Architect built, why not the others,
 * and the risks.
 *
 * Pure and honest: it only assembles what the system measured or computed. A photo that was not fetched is `null` with the reason,
 * never a stock picture; a section without data says what is missing and how to get it.
 */
import type { CandidateInput, MetricResult, Verdict } from "@evolvix/gatekeeper";
import type { DirectorPlan } from "./director.js";
import type { RigorReport } from "./rigor.js";
import { sectorOf, type BrandProposal } from "./winners.js";

export const DOSSIER_POLICY = {
  version: "evolvix-dossier-2026.12",
  /** Metric score bands: for (≥), to watch, against (<). */
  stance: { forMin: 0.7, againstBelow: 0.4 },
  /** Organic competitors shown (by revenue, sponsored rows left out). */
  competitors: 10,
  /** Under this many reviews a seller counts as a newcomer: the niche lets new brands in. */
  newcomerReviews: 100,
  /** Top keywords used for the search volume and the median CPC. */
  keywords: 10,
  /** A defect with at least this share of the negative reviews is part of the opportunity. */
  defectMinShare: 0.15,
} as const;
export type DossierPolicy = typeof DOSSIER_POLICY;

export type Stance = "A_FAVOR" | "VIGILAR" | "EN_CONTRA";

/** One organic row of the niche's Xray (as the importer normalised it). */
export interface XrayRow {
  asin: string;
  title?: string | null;
  brand?: string | null;
  price: number;
  monthlySales: number;
  monthlyRevenue: number;
  bsr?: number | null;
  reviews: number;
  rating: number;
  sponsored?: boolean | null;
  salesTrend90d?: number | null;
}

export interface DossierInput {
  plan: DirectorPlan;
  product: {
    productId: string;
    name: string;
    category: string;
    niche: { projectId: string; name: string } | null;
    asin: string | null;
    /** Photos of the product (market study of its reference ASIN), MAIN first. */
    images: Array<{ url: string; variant: string }>;
    /** Where the photos come from (e.g. «SP-API Catalog · AMAZON_US · 2026-12-10») or why there are none. */
    imagesSource: string;
  };
  evaluation: { id: string; evaluatedAt: string; totalScore: number; verdict: Verdict; metrics: MetricResult[] } | null;
  candidate: CandidateInput | null;
  xray: { rows: XrayRow[]; importedAt: string; fileName: string } | null;
  /** Competitor photos by ASIN (null = not available, with the reason in `competitorImagesNote`). */
  competitorImages: Readonly<Record<string, string | null>>;
  competitorImagesNote: string;
  brands: { date: string; proposals: BrandProposal[] } | null;
  /** SANDBOX: photos are drawings from the recordings and the data is demonstration data. */
  mode: "LIVE" | "SANDBOX";
}

export interface Dossier {
  policyVersion: string;
  date: string;
  mode: "LIVE" | "SANDBOX";
  title: string;
  status: DirectorPlan["status"];
  headline: string;
  product: DossierInput["product"] & { marketplace: string; currency: string; price: number | null; totalScore: number | null; verdict: Verdict | null; evaluationId: string | null };
  /** «Por qué este nicho»: the short case, then each metric for or against. */
  why: { summary: string[]; metrics: Array<{ id: string; label: string; weight: number; score: number; points: number; stance: Stance; explanation: string; dataComplete: boolean }>; counts: Record<Stance, number> };
  market: null | {
    source: string;
    currency: string;
    revenueTop: number;
    unitsTop: number;
    sellers: number;
    price: { min: number; median: number; max: number };
    top3Share: number;
    medianReviews: number;
    avgRating: number;
    newcomers: number;
    medianTrend90d: number | null;
    amazonRetail: number;
    establishedBrands: number;
    keywords: { count: number; searchVolume: number; medianCpc: number | null; top: Array<{ keyword: string; searchVolume: number; cpc: number }> };
    readings: string[];
  };
  marketMissing: string | null;
  competitors: Array<{ rank: number; asin: string; title: string | null; brand: string | null; image: string | null; price: number; monthlySales: number; monthlyRevenue: number; revenueShare: number; reviews: number; rating: number; bsr: number | null; newcomer: boolean }>;
  competitorImagesNote: string;
  opportunity: { defects: Array<{ theme: string; share: number; solvable: boolean; fixCostPerUnit: number; action: string }>; note: string };
  numbers: null | {
    investmentEur: number;
    lotUnits: number;
    scenarios: Array<{ key: string; label: string; profitEur: number; roi: number; paybackDate: string | null }>;
    rigor: RigorReport | null;
  };
  brands: { date: string | null; sector: string; own: BrandProposal[]; sectorOthers: BrandProposal[]; note: string };
  others: { alternatives: DirectorPlan["alternatives"]; skipped: DirectorPlan["skipped"] };
  risks: string[];
  honesty: string;
  sources: string[];
}

const median = (xs: number[]): number => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};
const r2 = (x: number) => Math.round(x * 100) / 100;
const r4 = (x: number) => Math.round(x * 10000) / 10000;
const pct = (x: number) => `${Math.round(x * 100)} %`;
const num = (x: number) => String(Math.round(x)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");

export function stanceOf(score: number, policy: DossierPolicy = DOSSIER_POLICY): Stance {
  return score >= policy.stance.forMin ? "A_FAVOR" : score < policy.stance.againstBelow ? "EN_CONTRA" : "VIGILAR";
}

/** The niche dossier of the Director's chosen product. */
export function nicheDossier(input: DossierInput, policy: DossierPolicy = DOSSIER_POLICY): Dossier {
  const chosen = input.plan.chosen;
  const c = input.candidate;
  const mp = chosen?.marketplace ?? c?.primaryMarketplace ?? "AMAZON_US";
  const market = c?.markets.find((m) => m.marketplace === mp) ?? null;
  const currency: string = chosen?.currency ?? "USD";

  // ── why this niche: every metric, heaviest contribution first ──
  const metrics = (input.evaluation?.metrics ?? []).map((m) => ({
    id: m.id, label: m.label, weight: m.weight, score: r4(m.score), points: r2(m.points), stance: stanceOf(m.score, policy), explanation: m.explanation, dataComplete: m.dataComplete,
  })).sort((a, b) => b.weight - a.weight || a.id.localeCompare(b.id));
  const counts: Record<Stance, number> = { A_FAVOR: 0, VIGILAR: 0, EN_CONTRA: 0 };
  for (const m of metrics) counts[m.stance]++;
  const summary = [
    ...(chosen?.why ?? []),
    ...(input.evaluation ? [`Gatekeeper: ${input.evaluation.verdict} con ${input.evaluation.totalScore.toFixed(1).replace(".", ",")}/100 · ${counts.A_FAVOR} métricas a favor, ${counts.VIGILAR} a vigilar, ${counts.EN_CONTRA} en contra.`] : ["Sin evaluación guardada del producto: no hay desglose de las 12 métricas."]),
  ];

  // ── the market in numbers (organic first page of the Xray) ──
  const organic = (input.xray?.rows ?? []).filter((r) => !r.sponsored && r.asin).sort((a, b) => b.monthlyRevenue - a.monthlyRevenue || a.asin.localeCompare(b.asin));
  const seen = new Set<string>();
  const top = organic.filter((r) => (seen.has(r.asin) ? false : (seen.add(r.asin), true))).slice(0, policy.competitors);
  const revenueTop = top.reduce((s, r) => s + r.monthlyRevenue, 0);
  const kws = [...(c?.signals.keywords ?? [])].sort((a, b) => b.searchVolume - a.searchVolume || a.keyword.localeCompare(b.keyword)).slice(0, policy.keywords);
  const comps = c?.signals.competitors ?? [];
  let marketBlock: Dossier["market"] = null;
  if (top.length) {
    const prices = top.map((r) => r.price);
    const top3 = top.slice(0, 3).reduce((s, r) => s + r.monthlyRevenue, 0);
    const newcomers = top.filter((r) => r.reviews < policy.newcomerReviews).length;
    const trends = top.map((r) => r.salesTrend90d).filter((x): x is number => typeof x === "number");
    const top3Share = revenueTop > 0 ? top3 / revenueTop : 0;
    const cpcs = kws.map((k) => k.cpc).filter((x) => x > 0);
    const medianTrend = trends.length ? r4(median(trends)) : null;
    const readings = [
      `La primera página factura ${num(revenueTop)} ${currency}/mes (${num(top.reduce((s, r) => s + r.monthlySales, 0))} uds) entre ${top.length} vendedores orgánicos.`,
      top3Share >= 0.6 ? `Concentrado: el top 3 se lleva el ${pct(top3Share)}; entrar exige diferenciarse.` : `Repartido: el top 3 se lleva el ${pct(top3Share)}; hay sitio para un vendedor nuevo.`,
      newcomers ? `${newcomers} de ${top.length} venden con menos de ${policy.newcomerReviews} reseñas: el nicho deja entrar marcas nuevas.` : `Ninguno del top tiene menos de ${policy.newcomerReviews} reseñas: la barrera de reseñas es alta.`,
      ...(medianTrend !== null ? [`Tendencia de ventas a 90 días (mediana): ${medianTrend >= 0 ? "+" : ""}${pct(medianTrend)}.`] : []),
      ...(comps.some((x) => x.isAmazonRetail) ? ["Amazon vende como minorista en la primera página: riesgo de guerra de precios."] : []),
    ];
    marketBlock = {
      source: `Xray de Helium 10 · ${input.xray!.fileName} · ${input.xray!.importedAt.slice(0, 10)}`,
      currency, revenueTop: r2(revenueTop), unitsTop: top.reduce((s, r) => s + r.monthlySales, 0), sellers: top.length,
      price: { min: r2(Math.min(...prices)), median: r2(median(prices)), max: r2(Math.max(...prices)) },
      top3Share: r4(top3Share), medianReviews: Math.round(median(top.map((r) => r.reviews))), avgRating: r2(top.reduce((s, r) => s + r.rating, 0) / top.length),
      newcomers, medianTrend90d: medianTrend, amazonRetail: comps.filter((x) => x.isAmazonRetail).length, establishedBrands: comps.filter((x) => x.isEstablishedBrand).length,
      keywords: { count: kws.length, searchVolume: kws.reduce((s, k) => s + k.searchVolume, 0), medianCpc: cpcs.length ? r2(median(cpcs)) : null, top: kws.slice(0, 5).map((k) => ({ keyword: k.keyword, searchVolume: k.searchVolume, cpc: k.cpc })) },
      readings,
    };
  }
  const competitors = top.map((r, i) => ({
    rank: i + 1, asin: r.asin, title: r.title ?? null, brand: r.brand ?? null, image: input.competitorImages[r.asin] ?? null,
    price: r2(r.price), monthlySales: r.monthlySales, monthlyRevenue: r2(r.monthlyRevenue), revenueShare: revenueTop > 0 ? r4(r.monthlyRevenue / revenueTop) : 0,
    reviews: r.reviews, rating: r.rating, bsr: r.bsr ?? null, newcomer: r.reviews < policy.newcomerReviews,
  }));

  // ── the opening the competitors' reviews leave ──
  const defects = (c?.reviews?.defectClusters ?? []).filter((d) => d.shareOfNegativeReviews >= policy.defectMinShare)
    .sort((a, b) => b.shareOfNegativeReviews - a.shareOfNegativeReviews || a.theme.localeCompare(b.theme))
    .map((d) => ({ theme: d.theme, share: r4(d.shareOfNegativeReviews), solvable: d.solvable, fixCostPerUnit: r2(d.fixCostPerUnit),
      action: d.solvable ? `Corregirlo en la muestra (+${d.fixCostPerUnit.toFixed(2).replace(".", ",")} por unidad) y decirlo en el listing.` : "Sin arreglo conocido: vigilarlo, no prometerlo." }));

  // ── brands and sub-niches the Brand Architect built ──
  const sector = sectorOf(input.product.category);
  const proposals = input.brands?.proposals ?? [];
  const own = proposals.filter((b) => b.products.some((p) => p.productId === input.product.productId));
  const sectorOthers = proposals.filter((b) => !own.includes(b) && b.sector === sector);
  const brandNote = !input.brands ? "El Arquitecto de marcas aún no ha corrido (sale con el Top 5 diario, desde las 06:00)."
    : own.length ? `El producto entra en ${own.length === 1 ? "la marca" : "las marcas"} ${own.map((b) => b.codename).join(", ")} (${own[0]!.status === "PROPUESTA" ? "propuesta" : "en observación"}).`
    : sectorOthers.length ? `El producto aún no está en una marca; en su sector (${sector}) hay ${sectorOthers.length}.` : `Aún no hay marca en el sector ${sector}: hacen falta 2 productos con PASS y media ≥ 72.`;

  const rigor = chosen?.rigor ?? null;
  const risks = [...new Set([...(rigor?.blockers ?? []), ...(rigor?.warnings ?? []), ...(chosen?.conditions ?? []), ...(chosen?.risks ?? [])])];
  const photosNote = input.mode === "SANDBOX" ? " · SANDBOX: las fotos son dibujos de las grabaciones, no fotos reales" : "";
  return {
    policyVersion: policy.version,
    date: input.plan.date,
    mode: input.mode,
    title: `Informe del nicho · ${input.product.name}`,
    status: input.plan.status,
    headline: input.plan.headline,
    product: {
      ...input.product, marketplace: mp, currency, price: market ? r2(market.sellingPrice) : null,
      totalScore: input.evaluation?.totalScore ?? null, verdict: input.evaluation?.verdict ?? null, evaluationId: input.evaluation?.id ?? null,
      imagesSource: input.product.imagesSource + photosNote,
    },
    why: { summary, metrics, counts },
    market: marketBlock,
    marketMissing: marketBlock ? null : "Sin Xray activo del nicho: sube el export de Helium 10 en la casilla Xray del nicho.",
    competitors,
    competitorImagesNote: input.competitorImagesNote,
    opportunity: {
      defects,
      note: !c?.reviews?.defectClusters?.length ? "Sin reseñas minadas: el piloto automático las minará de los 5 competidores principales."
        : defects.length ? `${defects.filter((d) => d.solvable).length} defecto(s) con arreglo: es la diferencia que vende.` : `Ningún defecto llega al ${pct(policy.defectMinShare)} de las reseñas negativas.`,
    },
    numbers: chosen ? {
      investmentEur: chosen.investment.totalEur, lotUnits: chosen.lot.units,
      scenarios: chosen.scenarios.map((s) => ({ key: s.key, label: s.label, profitEur: s.eur.profit, roi: s.roi, paybackDate: s.paybackDate })),
      rigor,
    } : null,
    brands: { date: input.brands?.date ?? null, sector, own, sectorOthers, note: brandNote },
    others: { alternatives: input.plan.alternatives, skipped: input.plan.skipped.slice(0, 8) },
    risks,
    honesty: "Nadie puede garantizar el éxito de un lanzamiento. Lo que este informe garantiza es que cada número se ha empujado contra el caso malo y que cada dato dice de dónde sale; lo que es una referencia o una estimación va marcado.",
    sources: [
      input.evaluation ? `Evaluación de 12 puntos ${input.evaluation.id} (${input.evaluation.evaluatedAt.slice(0, 10)})` : "Sin evaluación",
      marketBlock ? marketBlock.source : "Sin Xray",
      `Fotos del producto: ${input.product.imagesSource}`,
      `Fotos de la competencia: ${input.competitorImagesNote}`,
      `Plan del Director ${input.plan.policyVersion} (${input.plan.date})` + (rigor ? ` · control de riesgo ${rigor.policyVersion}` : ""),
      input.brands ? `Arquitecto de marcas (${input.brands.date})` : "Sin informe de marcas",
    ],
  };
}
