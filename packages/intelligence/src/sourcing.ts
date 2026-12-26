import {
  computeUnitEconomics, convert, deriveComplianceRequirements, MARKETPLACE_PROFILES,
  type CandidateInput, type CertificationStatus, type GatekeeperPolicy, type MarketplaceId, type Region, type SourcingInput,
} from "@evolvix/gatekeeper";
import { unitCostUsd, scoreFactory } from "./analysis/scoring.js";
import { INTEL_POLICY, type IntelPolicy } from "./policy.js";
import type { FactoryOffer } from "./types.js";

/**
 * Sourcing & Factory Intelligence (War Room, screen 3). Pure and deterministic:
 * - every supplier quote × every marketplace of the candidate through the Gatekeeper's own unit economics
 *   (landed cost US on FOB + MPF/HMF, EU/UK on CIF; margin, ROI, lead time and knockouts);
 * - the regulatory requirements of the candidate per region (FDA, CE/UKCA…), with the certificates the
 *   suppliers mention in their quotes as evidence;
 * - the factories the swarm found, with an ESTIMATED landed cost per region for screening.
 */

export interface QuoteInput {
  supplier: string;
  /** Price per unit in USD at the quoted incoterm. */
  unitCost: number;
  incoterm: "FOB" | "EXW" | "DDP";
  moq: number;
  manufacturingDays: number;
  ddpTransitDays?: number;
  /** Region the DDP price delivers to (DDP US includes US duties: it is not valid for EU/UK). */
  ddpRegion?: Region;
  notes?: string;
}

export interface QuoteCell {
  marketplace: MarketplaceId;
  region: Region;
  currency: string;
  /** null when the quote cannot be costed in this marketplace (`error` says why). */
  landedCost: number | null;
  landedCostUsd: number | null;
  netMargin: number | null;
  roi: number | null;
  leadTimeDays: number | null;
  passes: boolean;
  complete: boolean;
  error: string | null;
}

export interface QuoteRow {
  id: string;
  supplier: string;
  source: "CANDIDATE" | "QUOTE";
  incoterm: QuoteInput["incoterm"];
  unitCost: number;
  moq: number;
  manufacturingDays: number;
  moqCashUsd: number;
  notes: string | null;
  warnings: string[];
  cells: QuoteCell[];
  /** Per region: the most conservative figures across its marketplaces (min margin/ROI, max landed and lead time). */
  regions: Array<{ region: Region; landedCostUsd: number | null; netMargin: number | null; roi: number | null; leadTimeDays: number | null; passes: boolean }>;
  /** Rule codes this supplier's notes give evidence for (certificates, test reports). */
  evidence: string[];
}

export interface RequirementAlert {
  code: string;
  region: Region;
  title: string;
  authority: string;
  note: string;
  status: CertificationStatus;
  family: string | null;
  /** NOT_FEASIBLE → CRITICAL · FEASIBLE without supplier evidence → WARN · OBTAINED or evidenced → OK. */
  level: "CRITICAL" | "WARN" | "OK";
  coveredBy: string[];
}

export interface SourcingBoard {
  productName: string;
  currencyNote: string;
  marketplaces: Array<{ marketplace: MarketplaceId; region: Region; currency: string }>;
  regions: Region[];
  rows: QuoteRow[];
  bestByRegion: Array<{ region: Region; supplier: string | null; roi: number | null; landedCostUsd: number | null }>;
  /** Landed cost US vs EU (USD, same quote): how much more expensive one destination is than the other. */
  usVsEu: Array<{ supplier: string; us: number | null; eu: number | null; gapPct: number | null }>;
  requirements: RequirementAlert[];
  families: Array<{ key: string; label: string; critical: number; warn: number; ok: number }>;
  thresholds: { minNetMargin: number; minRoi: number; knockoutDays: number };
  policyVersion: string;
}

const r4 = (x: number) => Math.round(x * 1e4) / 1e4;
const r2 = (x: number) => Math.round(x * 100) / 100;

export function buildSourcingBoard(c: CandidateInput, quotes: QuoteInput[], gk: GatekeeperPolicy, policy: IntelPolicy = INTEL_POLICY): SourcingBoard {
  const primaryRegion = MARKETPLACE_PROFILES[c.primaryMarketplace].region;
  const marketplaces = c.markets.map((m) => ({ marketplace: m.marketplace, region: MARKETPLACE_PROFILES[m.marketplace].region, currency: MARKETPLACE_PROFILES[m.marketplace].currency }));
  const regions = [...new Set(marketplaces.map((m) => m.region))];
  const { minNetMargin, minRoi } = gk.unitEconomics;
  const { receivingDays, knockoutDays } = gk.leadTime;

  const candidateQuote: QuoteInput = {
    supplier: "Cotización del candidato", unitCost: convert(c.sourcing.unitCost, c.sourcing.currency, "USD", c.fx), incoterm: c.sourcing.incoterm,
    moq: c.sourcing.moq, manufacturingDays: c.sourcing.manufacturingDays,
    ...(c.sourcing.ddpTransitDays !== undefined ? { ddpTransitDays: c.sourcing.ddpTransitDays } : {}),
    ...(c.sourcing.incoterm === "DDP" ? { ddpRegion: primaryRegion } : {}),
    notes: "La cotización con la que se evaluó el producto en el Gatekeeper.",
  };
  const all: Array<{ q: QuoteInput; source: QuoteRow["source"] }> = [
    { q: candidateQuote, source: "CANDIDATE" }, ...quotes.map((q) => ({ q, source: "QUOTE" as const })),
  ];

  const rows: QuoteRow[] = all.map(({ q, source }, i) => {
    const warnings: string[] = [];
    if (q.incoterm === "EXW") warnings.push("EXW: faltan los gastos en origen (transporte a puerto, despacho de exportación); pide precio FOB.");
    if (q.moq > c.sourcing.unitsPerShipment) warnings.push(`MOQ ${q.moq} > ${c.sourcing.unitsPerShipment} unidades por envío: más caja inmovilizada.`);
    const cells: QuoteCell[] = marketplaces.map(({ marketplace, region, currency }) => {
      const blank = { marketplace, region, currency, landedCost: null, landedCostUsd: null, netMargin: null, roi: null, leadTimeDays: null, passes: false, complete: false };
      const market = c.markets.find((m) => m.marketplace === marketplace)!;
      let sourcing: SourcingInput;
      if (q.incoterm === "DDP") {
        const dest = q.ddpRegion ?? primaryRegion;
        if (dest !== region) return { ...blank, error: `Precio DDP con destino ${dest}: no vale para ${region} (aranceles distintos).` };
        sourcing = { ...c.sourcing, unitCost: q.unitCost, currency: "USD", incoterm: "DDP", moq: q.moq, manufacturingDays: q.manufacturingDays, ddpTransitDays: q.ddpTransitDays ?? 0 };
        delete sourcing.freight;
      } else {
        if (!c.sourcing.freight) return { ...blank, error: "Cotización FOB/EXW, pero el candidato no tiene flete (se evaluó en DDP)." };
        sourcing = { ...c.sourcing, unitCost: q.unitCost, currency: "USD", incoterm: q.incoterm, moq: q.moq, manufacturingDays: q.manufacturingDays };
      }
      const ue = computeUnitEconomics(c.product, sourcing, market, c.fx);
      const leadTimeDays = q.manufacturingDays + ue.landed.transitDays + receivingDays;
      return {
        marketplace, region, currency, landedCost: r2(ue.landed.total), landedCostUsd: r2(convert(ue.landed.total, ue.currency, "USD", c.fx)),
        netMargin: r4(ue.netMargin), roi: r4(ue.roi), leadTimeDays, complete: ue.complete,
        passes: ue.complete && ue.netMargin >= minNetMargin && ue.roi >= minRoi && leadTimeDays <= knockoutDays, error: null,
      };
    });
    const regionRows = regions.map((region) => {
      const ok = cells.filter((x) => x.region === region && x.error === null);
      const pick = (f: (x: QuoteCell) => number | null, agg: (a: number, b: number) => number) => {
        const vs = ok.map(f).filter((v): v is number => v !== null);
        return vs.length ? vs.reduce((a, b) => agg(a, b)) : null;
      };
      return {
        region, landedCostUsd: pick((x) => x.landedCostUsd, Math.max), netMargin: pick((x) => x.netMargin, Math.min),
        roi: pick((x) => x.roi, Math.min), leadTimeDays: pick((x) => x.leadTimeDays, Math.max), passes: ok.length > 0 && ok.every((x) => x.passes),
      };
    });
    const leadKo = cells.find((x) => x.leadTimeDays !== null && x.leadTimeDays > knockoutDays);
    if (leadKo) warnings.push(`Plazo total ${leadKo.leadTimeDays} d supera el knockout de ${knockoutDays} d.`);
    return {
      id: `q${i}`, supplier: q.supplier, source, incoterm: q.incoterm, unitCost: r4(q.unitCost), moq: q.moq, manufacturingDays: q.manufacturingDays,
      moqCashUsd: r2(q.moq * q.unitCost), notes: q.notes ?? null, warnings, cells, regions: regionRows,
      evidence: evidenceCodes(q.notes ?? "", policy),
    };
  });

  const bestByRegion = regions.map((region) => {
    const cands = rows.map((r) => ({ r, reg: r.regions.find((x) => x.region === region)! })).filter((x) => x.reg.roi !== null);
    const best = cands.sort((a, b) => b.reg.roi! - a.reg.roi! || (a.reg.leadTimeDays ?? 0) - (b.reg.leadTimeDays ?? 0))[0];
    return { region, supplier: best?.r.supplier ?? null, roi: best?.reg.roi ?? null, landedCostUsd: best?.reg.landedCostUsd ?? null };
  });

  const usVsEu = regions.includes("US") && regions.includes("EU") ? rows.map((r) => {
    const us = r.regions.find((x) => x.region === "US")!.landedCostUsd;
    const eu = r.regions.find((x) => x.region === "EU")!.landedCostUsd;
    return { supplier: r.supplier, us, eu, gapPct: us !== null && eu !== null && us > 0 ? r4(eu / us - 1) : null };
  }) : [];

  const familyOf = (code: string) => policy.sourcing.families.find((f) => f.codes.includes(code))?.key ?? null;
  const requirements: RequirementAlert[] = deriveComplianceRequirements(c.product.attributes, regions, c.legal).map((req) => {
    const coveredBy = rows.filter((r) => r.evidence.includes(req.code)).map((r) => r.supplier);
    const level: RequirementAlert["level"] = req.status === "NOT_FEASIBLE" ? "CRITICAL" : req.status === "OBTAINED" || coveredBy.length ? "OK" : "WARN";
    return { ...req, family: familyOf(req.code), level, coveredBy };
  });
  const families = policy.sourcing.families.map((f) => {
    const rs = requirements.filter((r) => r.family === f.key);
    return { key: f.key, label: f.label, critical: rs.filter((r) => r.level === "CRITICAL").length, warn: rs.filter((r) => r.level === "WARN").length, ok: rs.filter((r) => r.level === "OK").length };
  }).filter((f) => f.critical + f.warn + f.ok > 0);

  return {
    productName: c.product.name,
    currencyNote: "Cotizaciones en USD; landed cost en la divisa de cada marketplace y en USD para comparar destinos (tipos del candidato).",
    marketplaces, regions, rows, bestByRegion, usVsEu, requirements, families,
    thresholds: { minNetMargin, minRoi, knockoutDays }, policyVersion: policy.version,
  };
}

/** Rule codes whose certificate patterns appear in a supplier's notes (a `cs:` prefix makes a pattern case-sensitive). */
export function evidenceCodes(notes: string, policy: IntelPolicy = INTEL_POLICY): string[] {
  if (!notes.trim()) return [];
  const re = (p: string) => (p.startsWith("cs:") ? new RegExp(p.slice(3)) : new RegExp(p, "i"));
  return Object.entries(policy.sourcing.certificateEvidence)
    .filter(([, patterns]) => patterns.some((p) => re(p).test(notes)))
    .map(([code]) => code);
}

export interface FactoryLead {
  id: string;
  platform: FactoryOffer["platform"];
  title: string;
  imageUrl: string | null;
  url: string | null;
  supplier: string;
  supplierYears: number;
  verified: boolean;
  tradeAssurance: boolean;
  rating: number | null;
  incoterm: FactoryOffer["incoterm"];
  moq: number;
  productionDays: number | null;
  customisation: string[];
  orders30d: number | null;
  tiers: Array<{ minQty: number; priceUsd: number }>;
  unitCostUsd: number;
  /** FOB × policy factor per region: an ESTIMATE for ranking, never a decision figure. */
  estimatedLandedUsd: Record<"US" | "EU" | "UK", number>;
  score: number;
  notes: string[];
}

/** The factories of the swarm's Alibaba/1688 radar, ranked by the factory score, with estimated landed costs. */
export function factoryLeads(offers: FactoryOffer[], policy: IntelPolicy = INTEL_POLICY): FactoryLead[] {
  const f = policy.screening.landedFactor;
  return offers.map((o) => {
    const unit = unitCostUsd(o, o.moq, policy);
    const s = scoreFactory(o, policy);
    return {
      id: o.id, platform: o.platform, title: o.title, imageUrl: o.imageUrl ?? null, url: o.url ?? null, supplier: o.supplierName,
      supplierYears: o.supplierYears, verified: o.verified, tradeAssurance: o.tradeAssurance, rating: o.rating, incoterm: o.incoterm,
      moq: o.moq, productionDays: o.productionDays,
      customisation: [o.oem ? "OEM" : null, o.odm ? "ODM" : null, o.privateLabel ? "Private label" : null].filter((x): x is string => x !== null),
      orders30d: o.orders30d,
      tiers: [...o.priceTiers].sort((a, b) => a.minQty - b.minQty).map((t) => ({ minQty: t.minQty, priceUsd: r2(o.currency === "CNY" ? t.price / policy.factory.cnyPerUsd : t.price) })),
      unitCostUsd: r2(unit),
      estimatedLandedUsd: { US: r2(unit * f.US), EU: r2(unit * f.EU), UK: r2(unit * f.UK) },
      score: s.score, notes: s.notes,
    };
  }).sort((a, b) => b.score - a.score || a.unitCostUsd - b.unitCostUsd || a.id.localeCompare(b.id));
}
