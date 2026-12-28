import {
  computeUnitEconomics, convert, DEFAULT_POLICY, MARKETPLACE_PROFILES,
  type CandidateInput, type GatekeeperPolicy, type MarketEconomicsInput, type MarketplaceId,
} from "@evolvix/gatekeeper";
import type { AmazonMarketView, AmazonPresence, ProductImage, SyncStepError } from "@evolvix/marketplaces";
import { OPS_POLICY, type OpsPolicy } from "./policy.js";

/**
 * Cross-market Amazon study of one product: what each Amazon marketplace really pays (Buy Box),
 * how crowded it is (offers, BSR, Amazon Retail) and what we would earn there — unit economics
 * computed by the Gatekeeper with that marketplace's real SP-API fees at that price.
 *
 * Pure: the views come from the connectors, the candidate from the latest evaluation, time is injected.
 */

export type StudyClass = "VIABLE" | "MARGEN_INSUFICIENTE" | "AMAZON_RETAIL" | "SIN_PRESENCIA" | "SIN_ECONOMIA" | "SIN_DATOS";

export interface StudyEconomics {
  /** Marketplace whose import/operations costs were used (same marketplace, else same region). */
  template: MarketplaceId;
  sellingPrice: number;
  netRevenue: number;
  referralFee: number;
  fulfillmentFee: number;
  landedCost: number;
  netProfit: number;
  netProfitUsd: number;
  netMargin: number;
  roi: number;
  breakEvenAcos: number;
  complete: boolean;
  missing: string[];
  assumptions: string[];
  feeSources: { referral: string; fulfillment: string };
}

export interface StudyRow {
  marketplace: MarketplaceId;
  presence: AmazonPresence;
  mode: AmazonMarketView["mode"];
  currency: string;
  title?: string;
  brand?: string;
  /** Buy Box price (or lowest offer when there is no Buy Box), local currency. */
  price?: number;
  lowestPrice?: number;
  priceUsd?: number;
  bsr?: number;
  bsrCategory?: string;
  offerCount?: number;
  amazonRetail?: boolean;
  fees?: { price: number; referralFee: number; fulfillmentFee: number | null; totalFees: number; source: string };
  economics?: StudyEconomics;
  classification: StudyClass;
  reasons: string[];
  errors: SyncStepError[];
}

export interface MarketStudyResult {
  version: string;
  productId: string;
  productName: string;
  asin: string;
  generatedAt: string;
  evaluationId: string | null;
  modes: string[];
  rows: StudyRow[];
  images: ProductImage[];
  summary: {
    listed: number;
    notListed: number;
    viable: number;
    amazonRetail: number;
    best: { marketplace: MarketplaceId; netMargin: number; roi: number; netProfitUsd: number } | null;
    /** Listed marketplaces whose economics cannot be computed: what is missing. */
    gaps: Array<{ marketplace: MarketplaceId; reason: string }>;
  };
}

export interface StudyInput {
  productId: string;
  productName: string;
  asin: string;
  views: AmazonMarketView[];
  /** Latest evaluation's candidate (costs, sourcing, FX); null → market data only. */
  candidate: CandidateInput | null;
  evaluationId: string | null;
  generatedAt: Date;
}

const pct = (x: number) => `${(x * 100).toFixed(1).replace(".", ",")} %`;
const COST_FIELDS = [
  "dutyRate", "additionalTariffRate", "returnRate", "unsellableReturnShare", "avgMonthsInStorage",
  "storageCostPerUnitMonth", "inboundFeePerUnit", "returnProcessingFee",
] as const satisfies ReadonlyArray<keyof MarketEconomicsInput>;

/** Import/operations cost template for a marketplace: the candidate's own market, else one of the same region. */
export function costTemplate(candidate: CandidateInput, marketplace: MarketplaceId): MarketEconomicsInput | null {
  const amazon = candidate.markets.filter((m) => MARKETPLACE_PROFILES[m.marketplace].channel === "AMAZON");
  const same = amazon.find((m) => m.marketplace === marketplace);
  if (same) return same;
  const region = MARKETPLACE_PROFILES[marketplace].region;
  return amazon.find((m) => MARKETPLACE_PROFILES[m.marketplace].region === region) ?? null;
}

/**
 * Market input for the study: the marketplace's Buy Box as price, its SP-API fees, and the import
 * and operations costs of the template. Fields that belong to another marketplace (VAT override,
 * fees) are never carried over.
 */
export interface StudyFees { referralRate: number; fulfillmentFee: number | null; sourceLabel: string }

export function studyMarketInput(template: MarketEconomicsInput, view: { marketplace: MarketplaceId; fees: StudyFees | null }, price: number): { input: MarketEconomicsInput; assumptions: string[] } {
  const sameMarket = template.marketplace === view.marketplace;
  const input: MarketEconomicsInput = { marketplace: view.marketplace, sellingPrice: price, dutyRate: template.dutyRate, additionalTariffRate: template.additionalTariffRate,
    returnRate: template.returnRate, unsellableReturnShare: template.unsellableReturnShare, avgMonthsInStorage: template.avgMonthsInStorage };
  for (const f of COST_FIELDS) if (template[f] !== undefined) (input as unknown as Record<string, number>)[f] = template[f] as number;
  const assumptions = [`Precio de venta = Buy Box de ${view.marketplace} (${price})`];
  if (sameMarket) {
    if (template.vatRate !== undefined) input.vatRate = template.vatRate;
  } else {
    assumptions.push(`Aranceles, devoluciones y almacenaje tomados de ${template.marketplace} (misma región)`);
  }
  if (view.fees) {
    input.referralRate = view.fees.referralRate;
    input.feeSource = { referral: view.fees.sourceLabel };
    if (view.fees.fulfillmentFee !== null) {
      input.fulfillmentFee = view.fees.fulfillmentFee;
      input.feeSource.fulfillment = view.fees.sourceLabel;
    }
  } else if (sameMarket && template.fulfillmentFee !== undefined) {
    input.fulfillmentFee = template.fulfillmentFee;
    assumptions.push(`Sin tarifas de SP-API: fulfilment del candidato (${template.fulfillmentFee})`);
  }
  return { input, assumptions };
}

const ORDER: MarketplaceId[] = ["AMAZON_US", "AMAZON_UK", "AMAZON_DE", "AMAZON_FR", "AMAZON_IT", "AMAZON_ES", "AMAZON_PT"];

export function buildMarketStudy(s: StudyInput, policy: OpsPolicy = OPS_POLICY, gatekeeper: GatekeeperPolicy = DEFAULT_POLICY): MarketStudyResult {
  const { minNetMargin, minRoi } = gatekeeper.unitEconomics;
  const views = [...s.views].sort((a, b) => ORDER.indexOf(a.marketplace) - ORDER.indexOf(b.marketplace));
  const rows = views.map((v) => studyRow(v, s.candidate, minNetMargin, minRoi));

  const seen = new Set<string>();
  const images: ProductImage[] = [];
  for (const v of views) for (const img of v.observation?.images ?? []) if (!seen.has(img.url)) { seen.add(img.url); images.push(img); }
  images.sort((a, b) => Number(b.variant === "MAIN") - Number(a.variant === "MAIN"));

  const viable = rows.filter((r) => r.classification === "VIABLE" && r.economics);
  const best = viable.reduce<StudyRow | null>((acc, r) => (!acc || r.economics!.netProfitUsd > acc.economics!.netProfitUsd + 1e-9 ? r : acc), null);
  return {
    version: policy.version,
    productId: s.productId, productName: s.productName, asin: s.asin,
    generatedAt: s.generatedAt.toISOString(), evaluationId: s.evaluationId,
    modes: [...new Set(views.map((v) => v.mode))],
    rows, images,
    summary: {
      listed: rows.filter((r) => r.presence === "LISTED").length,
      notListed: rows.filter((r) => r.presence === "NOT_LISTED").length,
      viable: viable.length,
      amazonRetail: rows.filter((r) => r.amazonRetail).length,
      best: best ? { marketplace: best.marketplace, netMargin: best.economics!.netMargin, roi: best.economics!.roi, netProfitUsd: best.economics!.netProfitUsd } : null,
      gaps: rows.filter((r) => r.classification === "SIN_ECONOMIA").map((r) => ({ marketplace: r.marketplace, reason: r.reasons[0] ?? "" })),
    },
  };
}

function studyRow(v: AmazonMarketView, candidate: CandidateInput | null, minNetMargin: number, minRoi: number): StudyRow {
  const profile = MARKETPLACE_PROFILES[v.marketplace];
  const o = v.observation;
  const row: StudyRow = { marketplace: v.marketplace, presence: v.presence, mode: v.mode, currency: profile.currency, classification: "SIN_DATOS", reasons: [], errors: v.errors };
  if (o) {
    if (o.title) row.title = o.title;
    if (o.brand) row.brand = o.brand;
    if (o.price !== undefined) row.price = o.price;
    if (o.lowestPrice !== undefined) row.lowestPrice = o.lowestPrice;
    if (o.bsr !== undefined) row.bsr = o.bsr;
    if (o.bsrCategory) row.bsrCategory = o.bsrCategory;
    if (o.offerCount !== undefined) row.offerCount = o.offerCount;
    if (o.amazonRetailOffer !== undefined) row.amazonRetail = o.amazonRetailOffer;
  }
  if (v.fees) row.fees = { price: v.fees.price, referralFee: v.fees.referralFee, fulfillmentFee: v.fees.fulfillmentFee, totalFees: v.fees.totalFees, source: v.fees.sourceLabel };
  const price = v.feePrice;
  if (price !== null && candidate) {
    try { row.priceUsd = convert(price, profile.currency, "USD", candidate.fx); } catch { /* FX gap: shown without USD */ }
  }

  if (v.presence === "ERROR" || v.presence === "UNCONFIGURED") {
    row.reasons.push(v.errors[0]?.message ?? "sin datos del conector");
    return row;
  }
  if (v.presence === "NOT_LISTED") {
    row.classification = "SIN_PRESENCIA";
    row.reasons.push(`El ASIN no se vende en ${v.marketplace}: sin referencia de precio ni competencia`);
    return row;
  }

  // Economics
  const template = candidate ? costTemplate(candidate, v.marketplace) : null;
  if (!candidate) row.reasons.push("Sin evaluación del producto: faltan coste, aprovisionamiento y aranceles");
  else if (!template) row.reasons.push(`Sin costes de importación para la región ${profile.region}: añade un mercado de esa región a la evaluación (arancel, devoluciones, almacenaje)`);
  else if (price === null) row.reasons.push("Sin Buy Box ni ofertas nuevas: no hay precio de referencia");
  if (candidate && template && price !== null) {
    const { input, assumptions } = studyMarketInput(template, v, price);
    try {
      const ue = computeUnitEconomics(candidate.product, candidate.sourcing, input, candidate.fx);
      row.economics = {
      template: template.marketplace, sellingPrice: price, netRevenue: ue.netRevenue, referralFee: ue.referralFee, fulfillmentFee: ue.fulfillmentFee,
      landedCost: ue.landed.total, netProfit: ue.netProfit, netProfitUsd: convert(ue.netProfit, profile.currency, "USD", candidate.fx),
      netMargin: ue.netMargin, roi: ue.roi, breakEvenAcos: ue.breakEvenAcos, complete: ue.complete, missing: ue.missing,
      assumptions: [...assumptions, ...ue.assumptions], feeSources: ue.feeSources,
    };
      if (!ue.complete) row.reasons.push(`Economía incompleta: falta ${ue.missing.join(", ")}`);
    } catch (err) {
      row.reasons.push(`No se pudo calcular la economía: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  const e = row.economics;
  if (row.amazonRetail) {
    row.classification = "AMAZON_RETAIL";
    row.reasons.unshift("Amazon Retail vende este ASIN: compite en la Buy Box con el propio Amazon");
  } else if (!e || !e.complete) {
    row.classification = "SIN_ECONOMIA";
  } else if (e.netMargin < minNetMargin || e.roi < minRoi) {
    row.classification = "MARGEN_INSUFICIENTE";
    row.reasons.push(`Margen neto ${pct(e.netMargin)} (mínimo ${pct(minNetMargin)}) · ROI ${pct(e.roi)} (mínimo ${pct(minRoi)})`);
  } else {
    row.classification = "VIABLE";
    row.reasons.push(`Margen neto ${pct(e.netMargin)} · ROI ${pct(e.roi)} · ACOS de equilibrio ${pct(e.breakEvenAcos)}`);
  }
  return row;
}
