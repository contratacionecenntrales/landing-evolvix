import { convert, MARKETPLACE_PROFILES, type FxRates, type GatekeeperPolicy, type MarketplaceId, type UnitEconomics } from "@evolvix/gatekeeper";
import type { MarketObservation } from "@evolvix/marketplaces";
import { OPS_POLICY, type OpsPolicy } from "./policy.js";
import type { MarketStudyResult, StudyClass } from "./study.js";

/**
 * Market Matrix (War Room, screen 5): one product read across Amazon US/EU, Walmart and TikTok Shop.
 * Pure: it only arranges what the system already measured, with its provenance —
 * - Amazon: the cross-market study (Buy Box price, presence, Amazon Retail, SP-API fees at that price);
 * - Walmart / TikTok: the latest connector observation of our listing and its fee quote;
 * - economics: the study's (at the market price) or else the latest evaluation's (at our price).
 * A cell with nothing measured says so; nothing is estimated here.
 */
export interface MatrixListing {
  marketplace: MarketplaceId;
  externalId: string;
  sellingPrice: number;
  currency: string;
  observation: MarketObservation | null;
  fee: { sourceLabel: string; estimated: boolean; totalFees: number } | null;
}

export interface MatrixInput {
  study: Pick<MarketStudyResult, "rows" | "generatedAt"> | null;
  evaluation: { id: string; unitEconomics: Record<string, UnitEconomics>; fx: FxRates | null } | null;
  listings: MatrixListing[];
  gatekeeper: GatekeeperPolicy;
}

export type MatrixStatus = StudyClass | "NO_EVALUADO";

export interface MatrixRow {
  marketplace: MarketplaceId;
  channel: string;
  region: string;
  currency: string;
  presence: "LISTED" | "NOT_LISTED" | "OWN_LISTING" | "UNKNOWN";
  price: number | null;
  priceSource: "BUY_BOX" | "OBSERVED" | "OUR_PRICE" | null;
  offers: number | null;
  bsr: number | null;
  reviews: number | null;
  amazonRetail: boolean | null;
  fees: { total: number | null; source: string; estimated: boolean } | null;
  economics: { netMargin: number; roi: number; netProfit: number; netProfitUsd: number | null; breakEvenAcos: number; basis: "STUDY" | "EVALUATION"; complete: boolean; missing: string[] } | null;
  status: MatrixStatus;
  notes: string[];
}

export interface MarketMatrix {
  rows: MatrixRow[];
  summary: {
    viable: number;
    measured: number;
    byChannel: Array<{ channel: string; viable: number; total: number }>;
    best: { marketplace: MarketplaceId; netMargin: number; netProfitUsd: number | null } | null;
  };
  studyAt: string | null;
  policyVersion: string;
}

const CHANNEL: Record<string, string> = { AMAZON: "Amazon", WALMART: "Walmart", TIKTOK: "TikTok Shop" };

export function buildMarketMatrix(input: MatrixInput, policy: OpsPolicy = OPS_POLICY): MarketMatrix {
  const { minNetMargin, minRoi } = input.gatekeeper.unitEconomics;
  const evalMarkets = Object.keys(input.evaluation?.unitEconomics ?? {}) as MarketplaceId[];
  const columns = [...policy.matrix.marketplaces, ...evalMarkets.filter((m) => !policy.matrix.marketplaces.includes(m))];

  const rows: MatrixRow[] = columns.map((mp) => {
    const prof = MARKETPLACE_PROFILES[mp];
    const base = { marketplace: mp, channel: CHANNEL[prof.channel] ?? prof.channel, region: prof.region, currency: prof.currency };
    const notes: string[] = [];
    const ue = input.evaluation?.unitEconomics[mp] ?? null;
    const toUsd = (v: number) => (input.evaluation?.fx ? convert(v, prof.currency, "USD", input.evaluation.fx) : null);
    const evalEconomics = ue ? {
      netMargin: ue.netMargin, roi: ue.roi, netProfit: ue.netProfit, netProfitUsd: toUsd(ue.netProfit), breakEvenAcos: ue.breakEvenAcos,
      basis: "EVALUATION" as const, complete: ue.complete, missing: ue.missing,
    } : null;
    const classify = (e: MatrixRow["economics"]): MatrixStatus =>
      !e ? "NO_EVALUADO" : !e.complete ? "SIN_ECONOMIA" : e.netMargin >= minNetMargin && e.roi >= minRoi ? "VIABLE" : "MARGEN_INSUFICIENTE";

    if (prof.channel === "AMAZON") {
      const s = input.study?.rows.find((r) => r.marketplace === mp);
      if (s) {
        const e = s.economics;
        const economics = e ? {
          netMargin: e.netMargin, roi: e.roi, netProfit: e.netProfit, netProfitUsd: e.netProfitUsd, breakEvenAcos: e.breakEvenAcos,
          basis: "STUDY" as const, complete: e.complete, missing: e.missing,
        } : evalEconomics;
        if (!e && evalEconomics) notes.push("Sin economía del estudio a precio de mercado: se muestra la de la evaluación a nuestro precio.");
        notes.push(...s.reasons);
        return {
          ...base, presence: s.presence === "LISTED" ? "LISTED" : s.presence === "NOT_LISTED" ? "NOT_LISTED" : "UNKNOWN",
          price: s.price ?? null, priceSource: s.price !== undefined ? "BUY_BOX" : null,
          offers: s.offerCount ?? null, bsr: s.bsr ?? null, reviews: null, amazonRetail: s.amazonRetail ?? null,
          fees: s.fees ? { total: s.fees.totalFees, source: s.fees.source, estimated: false } : null,
          // without study economics the study's own verdict stands (e.g. SIN_ECONOMIA: listed, import costs missing) unless the evaluation measured it
          economics, status: e || !evalEconomics ? s.classification : classify(economics), notes,
        };
      }
    }

    const l = input.listings.find((x) => x.marketplace === mp) ?? null;
    const o = l?.observation ?? null;
    if (l && !o) notes.push("Listing vinculado, aún sin observación del conector.");
    if (!l && !ue) notes.push(prof.channel === "AMAZON" ? "Sin estudio de mercado: vincula un ASIN y lanza el estudio." : "Sin listing ni evaluación en este canal.");
    if (ue && !ue.complete) notes.push(`Faltan datos: ${ue.missing.join(", ")}.`);
    return {
      ...base,
      presence: o ? "OWN_LISTING" : "UNKNOWN",
      price: o?.price ?? (ue ? ue.grossPrice : null),
      priceSource: o?.price !== undefined ? "OBSERVED" : ue ? "OUR_PRICE" : null,
      offers: o?.offerCount ?? null, bsr: o?.bsr ?? null, reviews: o?.reviews ?? null, amazonRetail: o?.amazonRetailOffer ?? null,
      fees: l?.fee ? { total: l.fee.totalFees, source: l.fee.sourceLabel, estimated: l.fee.estimated }
        : ue ? { total: null, source: `${ue.feeSources.referral} · ${ue.feeSources.fulfillment}`, estimated: ue.fulfillmentFeeEstimated } : null,
      economics: evalEconomics, status: classify(evalEconomics), notes,
    };
  });

  const measured = rows.filter((r) => r.economics);
  const viable = rows.filter((r) => r.status === "VIABLE");
  const best = [...viable].sort((a, b) => b.economics!.netMargin - a.economics!.netMargin || a.marketplace.localeCompare(b.marketplace))[0];
  const channels = [...new Set(rows.map((r) => r.channel))];
  return {
    rows,
    summary: {
      viable: viable.length, measured: measured.length,
      byChannel: channels.map((c) => ({ channel: c, viable: rows.filter((r) => r.channel === c && r.status === "VIABLE").length, total: rows.filter((r) => r.channel === c).length })),
      best: best ? { marketplace: best.marketplace, netMargin: best.economics!.netMargin, netProfitUsd: best.economics!.netProfitUsd } : null,
    },
    studyAt: input.study?.generatedAt ?? null,
    policyVersion: policy.version,
  };
}
