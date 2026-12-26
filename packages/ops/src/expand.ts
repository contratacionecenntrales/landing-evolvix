import { MARKETPLACE_PROFILES, type CandidateInput, type MarketEconomicsInput, type MarketplaceId } from "@evolvix/gatekeeper";
import { MARKET_TARGETS, marketplaceLabel, type MarketKey } from "./markets.js";
import { costTemplate, studyMarketInput, type StudyRow } from "./study.js";

/**
 * Llevar un producto a otro país (mercados por país).
 *
 * A product evaluated in one Amazon can be evaluated in another one of the same customs region **only with measured data**:
 * the latest market study gives that marketplace's Buy Box price and its SP-API fees at that price (referral and FBA), and
 * the evaluation gives the import costs of the same region (tariff, returns, storage). Nothing is estimated: without a study,
 * without SP-API fees, without a market of that region in the evaluation, with Amazon Retail on the Buy Box or with a
 * margin below the knockouts the product is not taken there and the reason says what is missing.
 *
 * Pure: candidate, study and time are injected.
 */
export const EXPAND_POLICY = {
  version: "evolvix-expand-2026.12",
  /** A study older than this does not price a new market (prices and fees move). */
  maxStudyAgeDays: 30,
  /** Products re-evaluated per run (each one is a new Gatekeeper evaluation). */
  maxProductsPerRun: 12,
} as const;
export type ExpandPolicy = typeof EXPAND_POLICY;

export type ExpandStatus =
  | "READY" | "ALREADY" | "NO_STUDY" | "STALE_STUDY" | "NOT_LISTED" | "AMAZON_RETAIL"
  | "NO_FEES" | "NO_TEMPLATE" | "NOT_PROFITABLE" | "NO_ECONOMICS";

export interface ExpandOption {
  marketplace: MarketplaceId;
  status: ExpandStatus;
  reason: string;
  /** READY: the market input to add (study price + SP-API fees + import costs of the region). */
  market?: MarketEconomicsInput;
  assumptions: string[];
  netMargin?: number;
  roi?: number;
  price?: number;
  studyAt?: string;
}

export interface StudyLike { generatedAt: string; rows: StudyRow[] }

const money = (x: number, currency: string) => `${x.toFixed(2).replace(".", ",")} ${({ EUR: "€", GBP: "£", USD: "$" } as Record<string, string>)[currency] ?? currency}`;
const pct = (x: number) => `${(x * 100).toFixed(1).replace(".", ",")} %`;

/** Whether (and with which measured input) a candidate can be evaluated in `marketplace`. */
export function expansionOption(candidate: CandidateInput, study: StudyLike | null, marketplace: MarketplaceId, now: Date, policy: ExpandPolicy = EXPAND_POLICY): ExpandOption {
  const label = marketplaceLabel(marketplace);
  const out = (status: ExpandStatus, reason: string, extra: Partial<ExpandOption> = {}): ExpandOption => ({ marketplace, status, reason, assumptions: [], ...extra });
  if (candidate.markets.some((m) => m.marketplace === marketplace)) return out("ALREADY", `Ya está evaluado en ${label}.`);
  if (MARKETPLACE_PROFILES[marketplace]?.channel !== "AMAZON") return out("NO_STUDY", `${label}: solo los Amazon tienen estudio de mercado con tarifas de SP-API.`);
  if (!study) return out("NO_STUDY", `Sin estudio de mercado del producto: vincula su ASIN y ejecuta el estudio (precio y tarifas de ${label}).`);
  const ageDays = (now.getTime() - new Date(study.generatedAt).getTime()) / 86_400_000;
  const studyAt = study.generatedAt;
  if (ageDays > policy.maxStudyAgeDays) return out("STALE_STUDY", `El estudio de mercado tiene ${Math.floor(ageDays)} días (máx. ${policy.maxStudyAgeDays}): vuelve a ejecutarlo.`, { studyAt });
  const row = study.rows.find((r) => r.marketplace === marketplace);
  if (!row || row.presence !== "LISTED") return out("NOT_LISTED", `El ASIN no se vende en ${label}: sin precio ni competencia de referencia.`, { studyAt });
  if (row.amazonRetail) return out("AMAZON_RETAIL", `Amazon Retail vende este ASIN en ${label}: compite con el propio Amazon en la Buy Box.`, { studyAt });
  const price = row.economics?.sellingPrice ?? row.price;
  const fees = row.fees;
  if (price === undefined || !fees || fees.fulfillmentFee === null || !(fees.price > 0)) {
    return out("NO_FEES", `Sin precio o sin tarifas de SP-API (comisión y FBA) en ${label}.`, { studyAt });
  }
  const template = costTemplate(candidate, marketplace);
  if (!template) return out("NO_TEMPLATE", `La evaluación no tiene ningún mercado de la aduana de ${({ US: "EE. UU.", EU: "la UE", UK: "Reino Unido" } as Record<string, string>)[MARKETPLACE_PROFILES[marketplace].region] ?? label}: falta el arancel de esa región (evalúa el producto en un marketplace de esa aduana).`, { studyAt });
  const e = row.economics;
  if (!e || !e.complete) return out("NO_ECONOMICS", `Economía incompleta en ${label}${e?.missing.length ? `: falta ${e.missing.join(", ")}` : ""}.`, { studyAt });
  if (row.classification !== "VIABLE") {
    return out("NOT_PROFITABLE", `No es rentable en ${label}: margen ${pct(e.netMargin)} · ROI ${pct(e.roi)}.`, { studyAt, netMargin: e.netMargin, roi: e.roi, price });
  }
  const { input, assumptions } = studyMarketInput(template, { marketplace, fees: { referralRate: fees.referralFee / fees.price, fulfillmentFee: fees.fulfillmentFee, sourceLabel: fees.source } }, price);
  return {
    marketplace, status: "READY", market: input, studyAt, netMargin: e.netMargin, roi: e.roi, price,
    assumptions: [`Estudio de mercado del ${studyAt.slice(0, 10)}`, ...assumptions],
    reason: `Se vende en ${label} a ${money(price, MARKETPLACE_PROFILES[marketplace].currency)}: margen ${pct(e.netMargin)} · ROI ${pct(e.roi)} con las tarifas de SP-API.`,
  };
}

/** The candidate with the new markets added (the primary marketplace and the rest of the input unchanged). */
export function expandCandidate(candidate: CandidateInput, markets: MarketEconomicsInput[]): CandidateInput {
  const have = new Set(candidate.markets.map((m) => m.marketplace));
  const add = markets.filter((m) => !have.has(m.marketplace));
  return add.length ? { ...candidate, markets: [...candidate.markets, ...add] } : candidate;
}

/** The Amazon marketplaces a market key plans on (all of them for the global view). */
export function expansionTargets(market: MarketKey): MarketplaceId[] {
  if (market === "GLOBAL") return [...new Set(Object.values(MARKET_TARGETS).flat())] as MarketplaceId[];
  return [...MARKET_TARGETS[market]] as MarketplaceId[];
}

export const EXPAND_STATUS_LABEL: Record<ExpandStatus, string> = {
  READY: "Listo para evaluar", ALREADY: "Ya evaluado", NO_STUDY: "Sin estudio", STALE_STUDY: "Estudio antiguo",
  NOT_LISTED: "No se vende allí", AMAZON_RETAIL: "Amazon Retail", NO_FEES: "Sin tarifas", NO_TEMPLATE: "Sin arancel de la región",
  NOT_PROFITABLE: "No rentable", NO_ECONOMICS: "Economía incompleta",
};
