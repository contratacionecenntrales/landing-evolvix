/**
 * Director de Proyecto · inversión inicial (policy `evolvix-director-2026.12`).
 *
 * The CEO sets the capital for the first launch (by default 6.000 € of product from China) and keeps the PPC budget apart.
 * The Director's mission is the success of that project, so it plans it end to end and in numbers anyone can check:
 *
 * 1. **Which product**: among the pipeline's Gatekeeper PASS products, the ones that clear every Top 5 gate first; among
 *    them, the one whose *conservative* scenario pays best (a first launch has to survive the bad case, not shine in the good one).
 * 2. **How many units** fit the budget: samples, pre-shipment inspection and a contingency reserve come off the top; the rest
 *    buys the largest lot whose full cash cost (goods, prep, freight, insurance, fixed shipment costs, duties, MPF/HMF, inbound and
 *    the recoverable import VAT the border asks for) fits, with the landed cost recomputed for that lot size (fixed costs are spread
 *    over it). Below the supplier's MOQ the plan is conditional: negotiate the MOQ or pick another product.
 * 3. **When**: samples → order → production → inspection → sea freight → receiving → launch, with dates, from the same lead times
 *    the Gatekeeper scores (M12).
 * 4. **PPC apart**: launch campaigns (cost per order = median CPC of the niche's keywords / PPC conversion) and then a maintenance
 *    TACoS until the lot sells out.
 * 5. **Money and time**: a day-by-day cash simulation in three scenarios (conservative, base, optimistic: share of a typical
 *    top-10 seller's units, the conservative one also with a lower price and, when real launches showed optimistic forecasts, that
 *    bias) → sell-through, revenue, profit after ads, ROI on everything invested, peak cash need and the payback date.
 * 6. **Action plan**: every step with its day, date, owner and cost; what only a person can do (pay, publish, register the brand)
 *    is marked; KPIs with what to do if they are missed; the reorder date; risks.
 *
 * Pure and deterministic: facts and the start date in, plan out; no clock, no randomness, no I/O. Reference costs (samples,
 * inspection, photos) are versioned here and labelled as estimates: the real quotes replace them. Nobody can guarantee success;
 * the plan says what has to happen for it, and where to stop if it does not.
 */
import { launchDesk, type DeskReport } from "./launch-desk.js";
import { sectorOf } from "./winners.js";
import {
  computeUnitEconomics, convert, MARKETPLACE_PROFILES,
  type CandidateInput, type Channel, type Currency, type MarketEconomicsInput, type MarketplaceId, type UnitEconomics,
} from "@evolvix/gatekeeper";
import type { StorePlan } from "./shop.js";
import { RIGOR_POLICY, rigorReview, type PlanMoney, type RigorReport } from "./rigor.js";
import { marketplaceLabel } from "./markets.js";
import { PRUDENCE_POLICY, prudenceLines, prudenceReview, type PrudenceReport } from "./prudence.js";

export const DIRECTOR_POLICY = {
  version: "evolvix-director-2026.12.3", // .1: the whole team works for the project · .2: the CEO sells in the USA (Amazon US, USPTO) · .3: strict risk control (rigor)
  /** Where the first investment is sold (CEO, 2026-12-10: «En USA venderemos»). The plan uses this marketplace's economics;
   *  a candidate not evaluated there cannot be planned. null = each candidate's own primary marketplace. */
  targetMarketplace: "AMAZON_US" as MarketplaceId | null,
  budget: {
    /** Capital for the first lot (product), in EUR. PPC is planned apart. */
    productEur: 6000,
    /** Kept from the product budget for surprises (customs exam, relabelling, a price change at the factory). */
    reserveShare: 0.05,
  },
  /** One-off costs paid from the product budget (EUR, reference: the real quotes replace them). */
  productOneOffs: [
    { key: "samples", concept: "Muestras de 3 proveedores con envío exprés", eur: 150 },
    { key: "inspection", concept: "Inspección pre-envío en fábrica (AQL, empresa externa)", eur: 250 },
  ],
  /** Launch costs outside the product budget (EUR, reference: the real quotes replace them). */
  launchExtras: [
    { key: "content", concept: "Fotos de producto y contenido del listing", eur: 300, reference: true },
  ],
  /** Trademark in the office of the country where it sells (Brand Registry asks for that office's mark). Official fees for one class,
   *  online, in the office's currency: USPTO base application (2025 fee schedule), EUIPO, UK IPO. Lawyer fees not included. */
  trademark: {
    US: { office: "USPTO", amount: 350, currency: "USD" },
    EU: { office: "EUIPO", amount: 850, currency: "EUR" },
    UK: { office: "UK IPO", amount: 170, currency: "GBP" },
  } as Record<"US" | "EU" | "UK", { office: string; amount: number; currency: Currency }>,
  timeline: {
    /** Samples from China by express courier. */
    samplesDays: 10,
    /** Testing the samples (quality, measures, defects of the competitors' 1–3★ reviews, certificates). */
    sampleReviewDays: 4,
    /** Final terms, artwork and labels with the chosen supplier. */
    negotiationDays: 3,
    /** The inspection happens in the last days of production. */
    inspectionDays: 2,
  },
  /** Supplier payment terms (reference T/T 30/70). */
  depositShare: 0.3,
  /** Days from sale to marketplace payout, per channel. */
  payoutLagDays: { AMAZON: 14, TIKTOK: 8, WALMART: 14 } as Record<Channel, number>,
  importVatRecoveryDays: 60,
  sales: {
    /** A new listing does not sell like the leaders at once: the first days at a fraction of the scenario's rate. */
    rampDays: 30,
    rampFactor: 0.5,
    scenarios: [
      { key: "CONSERVADOR", label: "Conservador", shareOfTopSeller: 0.25, priceCut: 0.05 },
      { key: "BASE", label: "Base", shareOfTopSeller: 0.4, priceCut: 0 },
      { key: "OPTIMISTA", label: "Optimista", shareOfTopSeller: 0.6, priceCut: 0 },
    ],
    /** No lot sells out → the simulation stops here and says so. */
    maxHorizonDays: 730,
  },
  ppc: {
    launchDays: 30,
    /** Share of the launch's orders bought with PPC. */
    launchPpcShare: 0.7,
    /** Maintenance ad spend after the launch, as a share of net revenue. */
    steadyTacos: 0.1,
    /** Target ACOS for the bids, as a share of the break-even ACOS. */
    targetShareOfBreakEven: 0.8,
  },
  success: {
    /** Profit after ads / everything invested (product + PPC + launch costs), base scenario. */
    minRoi: 0.3,
    /** Base scenario must recover the cash by then (days from the start of the plan). */
    maxPaybackDays: 240,
  },
  /** Only these stages can receive the investment (decided against or archived products cannot). */
  excludedStages: ["REJECTED", "ARCHIVED"] as readonly string[],
  alternatives: 3,
  /** The team works for the project day and night (autopilot orders, within its caps). */
  team: {
    /** Jarvis + the 2 Heads + the 6 agents review the chosen product on every new evaluation and at least this often. */
    reviewEveryDays: 3,
    /** The scouts watch the chosen product's market this often (scraper credits in LIVE). */
    missionEveryHours: 24,
    /** SANDBOX only answers the recorded niches: the mission for a category (top level of the category path). */
    sandboxMissionByCategory: {
      "Home & Kitchen": "Investiga el nicho de utensilios de cocina en USA y Europa",
      "Kitchen & Dining": "Investiga el nicho de utensilios de cocina en USA y Europa",
      "Pet Supplies": "Investiga el nicho de accesorios para mascotas en USA y Europa",
    } as Readonly<Record<string, string>>,
  },
} as const;
type Widen<T> = T extends string ? string : T extends number ? number : T extends boolean ? boolean : T extends readonly (infer U)[] ? readonly Widen<U>[] : T extends object ? { readonly [K in keyof T]: Widen<T[K]> } : T;
export type DirectorPolicy = Widen<typeof DIRECTOR_POLICY>;

export interface DirectorCandidate {
  productId: string;
  name: string;
  category: string;
  stage: string;
  input: CandidateInput;
  totalScore: number;
  verdict: string;
  robustness: number;
  priceCushion: number;
  costCushion: number;
  weakestMetric: string | null;
  duplicate: boolean;
  /** First Top 5 gate it fails today: null = clears them all; undefined = today's Top 5 has not been computed. */
  topGate: string | null | undefined;
  /** What the team said about its latest evaluation (`teamVerdict`); undefined = not read (pure tests before .1). */
  team?: { reviewed: boolean; vetoed: boolean; reasons: string[]; proposal: "APPROVE" | "REJECT" | "HOLD" | null };
}

export interface DirectorBudget {
  productEur: number;
  /** The store (`storePlan`): marketplaces chosen by the CEO (the first receives the stock) and the niche; absent = defaults. */
  marketplaces?: string[];
  niche?: string | null;
  /** Optional ceiling for the PPC (EUR); null = the Director recommends it. */
  ppcCapEur: number | null;
  includeLaunchExtras: boolean;
  /** Most the CEO accepts to lose in the bad tail (EUR); absent/null = the prudence policy's share of the product budget. */
  maxLossEur?: number | null;
}

export interface DirectorInput {
  /** Start of the plan (local date YYYY-MM-DD). */
  date: string;
  budget: DirectorBudget;
  candidates: DirectorCandidate[];
  /** Days from arrival to sellable (Gatekeeper lead-time policy, as M12). */
  receivingDays: number;
  /** F17·E2 · real launches' price bias (actual − forecast, relative): an optimistic forecast lowers the conservative price. */
  priceBias?: number | null;
  /** Supplier quotes on file per product (rigor: the factory cost counts as measured with ≥ 2). */
  supplierQuotes?: Readonly<Record<string, number>>;
  /** Prudence simulations only: plan a future that loses money on every unit (sold at a loss) instead of refusing it. */
  allowUnitLoss?: boolean;
}

export interface ScenarioResult {
  key: string;
  label: string;
  assumption: string;
  dailyUnits: number;
  price: number;
  sellThroughDays: number | null;
  soldOutDate: string | null;
  revenueGross: number;
  revenueNet: number;
  ppcSpend: number;
  profit: number;
  /** Profit / (lot + PPC + launch costs). */
  roi: number;
  paybackDay: number | null;
  paybackDate: string | null;
  peakCashNeed: number;
  peakDay: number;
  eur: { revenueGross: number; ppcSpend: number; profit: number; peakCashNeed: number };
  curve: Array<{ day: number; cumulativeEur: number }>;
}

export interface PlanStep {
  /** The launch-desk agent that prepared the step (customs, trademark, tax, sector…); absent = the Director. */
  agent?: string;
  day: number;
  date: string;
  step: string;
  owner: "SISTEMA" | "CEO";
  kind: "PAGO" | "PUBLICAR" | "TRAMITE" | "AUTO" | "REVISION";
  costEur: number | null;
  detail: string;
}

export interface ProjectPlan {
  productId: string;
  name: string;
  category: string;
  marketplace: string;
  currency: Currency;
  /** Units of local currency per EUR. */
  perEur: number;
  totalScore: number;
  qualifiedTop5: boolean;
  /** The team's verdict on it (null = not read). */
  team: { reviewed: boolean; vetoed: boolean; reasons: string[]; proposal: "APPROVE" | "REJECT" | "HOLD" | null } | null;
  why: string[];
  conditions: string[];
  lot: {
    units: number;
    moq: number;
    moqOk: boolean;
    landedPerUnit: number;
    /** Cash per unit before the sale, including the recoverable import VAT. */
    cashPerUnit: number;
    breakdown: Array<{ concept: string; local: number; eur: number }>;
    oneOffs: Array<{ concept: string; eur: number }>;
    reserveEur: number;
    spentEur: number;
    leftoverEur: number;
    importVatRecoverableEur: number;
  };
  unit: { price: number; netRevenue: number; netProfit: number; netMargin: number; roi: number; breakEvenAcos: number };
  ppc: {
    cpc: number;
    conversionRate: number;
    costPerOrder: number;
    targetAcos: number;
    expectedAcos: number;
    maxBid: number;
    launchDays: number;
    launchDailyBudget: number;
    launchBudgetEur: number;
    steadyTacos: number;
    /** PPC until the lot sells out, base scenario (launch + maintenance). */
    totalBaseEur: number;
    capEur: number | null;
    overCap: boolean;
    split: Array<{ type: string; share: number; dailyBudget: number }>;
  };
  launchExtras: Array<{ concept: string; eur: number; reference: boolean }>;
  /** The four departments working on the plan (import & customs, brand & legal, tax, sector specialists). */
  desk: DeskReport;
  investment: { productEur: number; ppcEur: number; launchExtrasEur: number; totalEur: number };
  timeline: Array<{ key: string; label: string; day: number; date: string; endDay: number; endDate: string }>;
  scenarios: ScenarioResult[];
  breakEven: { units: number; shareOfLot: number; dailyUnitsNeeded: number | null };
  reorder: { day: number | null; date: string | null; note: string };
  actions: PlanStep[];
  kpis: Array<{ when: string; metric: string; target: string; ifNot: string }>;
  risks: string[];
  success: { definition: string; met: boolean; checks: Array<{ label: string; ok: boolean; value: string }> };
  /** Strict risk control (`rigorReview`): set by the Director's choice, absent in plans before .3. */
  rigor?: RigorReport;
  /** Probability of success, tail risk and staged investment (`prudenceReview`): set on the best candidates, absent before 2026-12-21. */
  prudence?: PrudenceReport;
}

export type DirectorStatus = "LISTO" | "CONDICIONAL" | "ESPERAR" | "SIN_CANDIDATOS";

export interface DirectorPlan {
  policyVersion: string;
  date: string;
  status: DirectorStatus;
  headline: string;
  mission: string;
  budget: DirectorBudget;
  chosen: ProjectPlan | null;
  alternatives: Array<{ productId: string; name: string; qualifiedTop5: boolean; units: number; moqOk: boolean; conservativeRoi: number; baseRoi: number; paybackDate: string | null; reason: string }>;
  skipped: Array<{ productId: string; name: string; reason: string }>;
  considered: number;
  /** The store: the budget spread over several sub-niches of one niche (`storePlan`), set by the runtime. */
  store?: StorePlan;
}

export class DirectorPlanError extends Error {}

const r2 = (x: number) => Math.round(x * 100) / 100;
const r4 = (x: number) => Math.round(x * 10000) / 10000;
const eurFmt = (x: number) => `${Math.round(x).toLocaleString("es-ES")} €`;
const pct = (x: number) => `${(x * 100).toFixed(1).replace(".", ",")} %`;

/** YYYY-MM-DD + n days (calendar arithmetic in UTC: no clock involved). */
export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) throw new DirectorPlanError(`Fecha no válida: ${date}`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function primaryMarket(c: CandidateInput): MarketEconomicsInput {
  const m = c.markets.find((x) => x.marketplace === c.primaryMarketplace);
  if (!m) throw new DirectorPlanError(`El candidato no trae la economía de su marketplace principal (${c.primaryMarketplace}).`);
  return m;
}

function economics(c: CandidateInput, units: number, price?: number): UnitEconomics {
  const m = primaryMarket(c);
  return computeUnitEconomics(c.product, { ...c.sourcing, unitsPerShipment: units }, price === undefined ? m : { ...m, sellingPrice: price }, c.fx);
}

/** Cash a unit needs before it is sold: landed cost plus the recoverable import VAT the border asks for. */
const cashPerUnit = (ue: UnitEconomics) => ue.landed.total + ue.landed.importVatRecoverable;

/** Largest lot whose full cash cost fits the money for goods (binary search; the total grows with the units). */
export function lotForBudget(c: CandidateInput, budgetLocal: number): { units: number; ue: UnitEconomics } | null {
  const total = (u: number) => cashPerUnit(economics(c, u)) * u;
  if (!(budgetLocal > 0) || total(1) > budgetLocal) return null;
  let lo = 1;
  let hi = 2;
  while (total(hi) <= budgetLocal && hi < 1_000_000) { lo = hi; hi *= 2; }
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (total(mid) <= budgetLocal) lo = mid; else hi = mid;
  }
  return { units: lo, ue: economics(c, lo) };
}

/**
 * Product budget (EUR) a lot of `units` needs in `marketplace`: its full cash cost (as `lotForBudget`) plus the one-off samples and
 * inspection, grossed up by the contingency reserve. The inverse of what `planProject` spends: planning with this budget buys ≥ `units`.
 */
export function budgetForUnits(c: CandidateInput, units: number, marketplace: MarketplaceId, policy: DirectorPolicy = DIRECTOR_POLICY): number {
  const cc: CandidateInput = { ...c, primaryMarketplace: marketplace };
  const currency = MARKETPLACE_PROFILES[marketplace].currency;
  const goodsEur = convert(cashPerUnit(economics(cc, Math.max(1, Math.ceil(units)))) * Math.max(1, Math.ceil(units)), currency, "EUR", c.fx);
  const oneOffsEur = policy.productOneOffs.reduce((s, o) => s + o.eur, 0);
  return (goodsEur + oneOffsEur) / (1 - policy.budget.reserveShare) + 0.01;
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2]! : (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2;
}

interface SimInput {
  units: number;
  ue: UnitEconomics;
  ueSale: UnitEconomics;
  dailyUnits: number;
  /** Launch PPC is a planned daily budget (the same in every scenario: what you decide to spend), then a maintenance TACoS. */
  launchDailyBudget: number;
  start: { po: number; shipped: number; arrival: number; onSale: number };
  lag: number;
  oneOffsLocal: { day0: number; inspection: number };
  extrasLocal: number;
  invested: number;
  storageMonths: number;
}

function simulate(s: SimInput, p: DirectorPolicy, toEur: (x: number) => number) {
  const l = s.ue.landed;
  const out = new Map<number, number>();
  const add = (day: number, amount: number) => { if (amount !== 0) out.set(day, (out.get(day) ?? 0) + amount); };
  add(0, -s.oneOffsLocal.day0 - s.extrasLocal);
  add(s.start.po, -p.depositShare * l.goods * s.units);
  add(s.start.shipped - p.timeline.inspectionDays, -s.oneOffsLocal.inspection);
  add(s.start.shipped, -((1 - p.depositShare) * l.goods + l.prep + l.freight + l.insurance + l.fixedShipmentCosts) * s.units);
  add(s.start.arrival, -(l.duty + l.additionalTariff + l.mpf + l.hmf + l.inbound + l.importVatRecoverable) * s.units);
  add(s.start.arrival + p.importVatRecoveryDays, l.importVatRecoverable * s.units);

  // a unit sold pays out what the marketplace leaves after its fees, returns, storage and affiliates = profit + landed (paid upfront)
  const payout = s.ueSale.netProfit + s.ueSale.landed.total;
  let remaining = s.units;
  let day = s.start.onSale;
  let ppc = 0;
  let revenueGross = 0;
  let revenueNet = 0;
  const end = s.start.onSale + p.sales.maxHorizonDays;
  while (remaining > 1e-9 && day < end) {
    const rate = day < s.start.onSale + p.sales.rampDays ? s.dailyUnits * p.sales.rampFactor : s.dailyUnits;
    const sold = Math.min(rate, remaining);
    remaining -= sold;
    revenueGross += sold * s.ueSale.grossPrice;
    revenueNet += sold * s.ueSale.netRevenue;
    const spend = day < s.start.onSale + p.ppc.launchDays ? s.launchDailyBudget : sold * s.ueSale.netRevenue * p.ppc.steadyTacos;
    ppc += spend;
    add(day, -spend);
    add(day + s.lag, sold * payout);
    day++;
  }
  const soldOut = remaining <= 1e-9;
  // storage: the evaluation assumed avgMonthsInStorage per unit; a slower sell-through keeps units longer (average = half the sell-through)
  const sellDays = day - s.start.onSale;
  const perUnitMonth = s.storageMonths > 0 ? s.ueSale.storageCost / s.storageMonths : 0;
  const extraMonths = Math.max(0, sellDays / 2 / 30 - s.storageMonths);
  const extraStorage = perUnitMonth * extraMonths * (s.units - remaining);
  add(day + s.lag, -extraStorage);
  const horizon = Math.max(...out.keys());
  let cum = 0;
  let peak = 0;
  let peakDay = 0;
  let payback: number | null = null;
  const curve: Array<{ day: number; cumulativeEur: number }> = [];
  for (let d = 0; d <= horizon; d++) {
    cum += out.get(d) ?? 0;
    if (cum < peak) { peak = cum; peakDay = d; payback = null; }
    if (payback === null && peak < 0 && d > peakDay && cum >= 0) payback = d;
    if (d % 7 === 0 || d === horizon) curve.push({ day: d, cumulativeEur: r2(toEur(cum)) });
  }
  const invested = s.invested + ppc;
  return {
    sellThroughDays: soldOut ? sellDays : null, extraStorage,
    revenueGross, revenueNet, ppc, profit: cum, roi: invested > 0 ? cum / invested : 0,
    payback, peakCashNeed: -peak, peakDay, curve,
  };
}

/** One project plan for one product (throws DirectorPlanError with the reason when it cannot be planned). */
export function planProject(cand: DirectorCandidate, input: DirectorInput, policy: DirectorPolicy = DIRECTOR_POLICY): ProjectPlan {
  const target = policy.targetMarketplace;
  if (target && !cand.input.markets.some((m) => m.marketplace === target)) {
    throw new DirectorPlanError(`No está evaluado en ${target}, donde se vende la primera inversión: evalúalo con ese mercado (formulario del nicho, «Otros mercados»).`);
  }
  const c: CandidateInput = target ? { ...cand.input, primaryMarketplace: target as MarketplaceId } : cand.input;
  const profile = MARKETPLACE_PROFILES[c.primaryMarketplace];
  const currency = profile.currency;
  const toLocal = (eur: number) => convert(eur, "EUR", currency, c.fx);
  const toEur = (local: number) => convert(local, currency, "EUR", c.fx);
  const perEur = toLocal(1);

  const oneOffs = policy.productOneOffs.map((o) => ({ concept: o.concept, eur: o.eur }));
  const oneOffsEur = oneOffs.reduce((s, o) => s + o.eur, 0);
  const reserveEur = input.budget.productEur * policy.budget.reserveShare;
  const goodsMoneyEur = input.budget.productEur - reserveEur - oneOffsEur;
  if (goodsMoneyEur <= 0) throw new DirectorPlanError(`Con ${eurFmt(input.budget.productEur)} no queda dinero para mercancía tras muestras, inspección y reserva.`);

  const lot = lotForBudget(c, toLocal(goodsMoneyEur));
  if (!lot) throw new DirectorPlanError(`Ni una unidad cabe en ${eurFmt(goodsMoneyEur)} para mercancía.`);
  const { units, ue } = lot;
  if (!ue.complete) throw new DirectorPlanError(`Faltan tarifas para ${c.primaryMarketplace}: ${ue.missing.join(", ")}.`);
  if (!(ue.netProfit > 0) && !input.allowUnitLoss) throw new DirectorPlanError(`Con un lote de ${units} uds pierde dinero por unidad antes de publicidad.`);
  const moqOk = units >= c.sourcing.moq;

  const kwCpc = c.signals.keywords.map((k) => k.cpc).filter((x) => x > 0);
  if (!kwCpc.length) throw new DirectorPlanError("Ninguna keyword trae CPC: no se puede planificar el PPC (sube Cerebro o Magnet al nicho).");
  const cvr = c.signals.ppcConversionRate;
  if (!(cvr > 0)) throw new DirectorPlanError("La conversión PPC es 0: no se puede planificar el PPC.");
  if (!(c.signals.monthlyUnits > 0)) throw new DirectorPlanError("Sin demanda (unidades/mes del Xray): no se pueden prever las ventas.");
  const cpc = median(kwCpc);
  const targetAcos = ue.breakEvenAcos * policy.ppc.targetShareOfBreakEven;
  const maxBid = targetAcos * ue.grossPrice * cvr;
  const bid = maxBid > 0 ? Math.min(cpc, maxBid) : cpc;
  const costPerOrder = bid / cvr;

  // timeline
  const t = policy.timeline;
  const po = t.samplesDays + t.sampleReviewDays + t.negotiationDays;
  const shipped = po + c.sourcing.manufacturingDays;
  const arrival = shipped + ue.landed.transitDays;
  const onSale = arrival + input.receivingDays;
  const lag = policy.payoutLagDays[profile.channel];

  const tm = policy.trademark[profile.region as "US" | "EU" | "UK"];
  const extras = input.budget.includeLaunchExtras
    ? [
        ...(tm ? [{ concept: `Solicitud de marca en la ${tm.office} (1 clase, tasa oficial; sin abogado)`, eur: r2(convert(tm.amount, tm.currency as Currency, "EUR", c.fx)), reference: false }] : []),
        ...policy.launchExtras.map((x) => ({ concept: x.concept, eur: x.eur, reference: x.reference })),
      ]
    : [];
  const extrasEur = extras.reduce((s, x) => s + x.eur, 0);
  const inspectionEur = policy.productOneOffs.find((o) => o.key === "inspection")?.eur ?? 0;
  const lotCashLocal = cashPerUnit(ue) * units;
  const lotInvestedLocal = ue.landed.total * units + toLocal(oneOffsEur);

  const baseShare = policy.sales.scenarios.find((x) => x.key === "BASE")?.shareOfTopSeller ?? policy.sales.scenarios[0]!.shareOfTopSeller;
  const launchDailyOrders = (c.signals.monthlyUnits / 30) * baseShare * policy.sales.rampFactor * policy.ppc.launchPpcShare;
  const launchDailyBudget = launchDailyOrders * costPerOrder;
  const launchBudgetEur = toEur(launchDailyBudget * policy.ppc.launchDays);
  const haircut = Math.max(0, -(input.priceBias ?? 0));
  const scenarios: ScenarioResult[] = policy.sales.scenarios.map((sc) => {
    const cut = sc.key === "CONSERVADOR" ? Math.max(sc.priceCut, haircut) : sc.priceCut;
    const price = ue.grossPrice * (1 - cut);
    const ueSale = cut > 0 ? economics(c, units, price) : ue;
    const dailyUnits = (c.signals.monthlyUnits / 30) * sc.shareOfTopSeller;
    const sim = simulate({
      units, ue, ueSale, dailyUnits, launchDailyBudget, storageMonths: primaryMarket(c).avgMonthsInStorage, start: { po, shipped, arrival, onSale }, lag,
      oneOffsLocal: { day0: toLocal(oneOffsEur - inspectionEur), inspection: toLocal(inspectionEur) }, extrasLocal: toLocal(extrasEur),
      invested: lotInvestedLocal + toLocal(extrasEur),
    }, policy, toEur);
    const assumption = `${Math.round(sc.shareOfTopSeller * 100)} % de las ventas de un vendedor típico del top 10 (${r2(dailyUnits)} uds/día; ${Math.round(policy.sales.rampFactor * 100)} % los primeros ${policy.sales.rampDays} días)`
      + (sim.extraStorage > 0 ? `; almacenaje extra ${r2(toEur(sim.extraStorage))} € por la venta más lenta` : "")
      + (cut > 0 ? ` y precio −${pct(cut)}${cut === haircut && haircut > sc.priceCut ? " (sesgo de los lanzamientos reales)" : ""}` : "");
    return {
      key: sc.key, label: sc.label, assumption, dailyUnits: r2(dailyUnits), price: r2(price),
      sellThroughDays: sim.sellThroughDays, soldOutDate: sim.sellThroughDays === null ? null : addDays(input.date, onSale + sim.sellThroughDays),
      revenueGross: r2(sim.revenueGross), revenueNet: r2(sim.revenueNet), ppcSpend: r2(sim.ppc), profit: r2(sim.profit), roi: r4(sim.roi),
      paybackDay: sim.payback, paybackDate: sim.payback === null ? null : addDays(input.date, sim.payback),
      peakCashNeed: r2(sim.peakCashNeed), peakDay: sim.peakDay,
      eur: { revenueGross: r2(toEur(sim.revenueGross)), ppcSpend: r2(toEur(sim.ppc)), profit: r2(toEur(sim.profit)), peakCashNeed: r2(toEur(sim.peakCashNeed)) },
      curve: sim.curve,
    };
  });
  const base = scenarios.find((s) => s.key === "BASE")!;
  const cons = scenarios.find((s) => s.key === "CONSERVADOR")!;

  const ppcCap = input.budget.ppcCapEur;
  const overCap = ppcCap !== null && base.eur.ppcSpend > ppcCap;

  // break-even: units whose payout after ads covers everything invested
  const perUnitAfterAds = ue.netProfit + ue.landed.total - ue.netRevenue * policy.ppc.steadyTacos;
  const investedLocal = lotInvestedLocal + toLocal(extrasEur) + launchDailyBudget * policy.ppc.launchDays;
  const beUnits = perUnitAfterAds > 0 ? Math.ceil(investedLocal / perUnitAfterAds) : Number.POSITIVE_INFINITY;
  const window = (base.sellThroughDays ?? policy.sales.maxHorizonDays);

  const leadDays = c.sourcing.manufacturingDays + ue.landed.transitDays + input.receivingDays + t.negotiationDays;
  const reorderDay = base.sellThroughDays === null ? null : onSale + base.sellThroughDays - leadDays;
  const reorder = reorderDay === null
    ? { day: null, date: null, note: "En el escenario base el lote no se agota en dos años: no hace falta reponer; revisa la demanda." }
    : reorderDay <= onSale + policy.ppc.launchDays
      ? { day: onSale + policy.ppc.launchDays, date: addDays(input.date, onSale + policy.ppc.launchDays), note: `El lote dura menos que el plazo de reposición (${leadDays} días): si a los ${policy.ppc.launchDays} días del lanzamiento se cumplen los KPI, pide el segundo lote ya.` }
      : { day: reorderDay, date: addDays(input.date, reorderDay), note: `Pide el segundo lote como tarde ese día (plazo ${leadDays} días: negociación, producción, mar y recepción) para no quedarte sin stock en el escenario base.` };

  const breakdownLocal: Array<[string, number]> = [
    ["Mercancía (precio de fábrica)", ue.landed.goods * units],
    ["Etiquetado y preparación", ue.landed.prep * units],
    ["Flete marítimo y seguro", (ue.landed.freight + ue.landed.insurance) * units],
    ["Costes fijos del envío (agente, despacho, transporte)", ue.landed.fixedShipmentCosts * units],
    ["Aranceles y tasas de aduana", (ue.landed.duty + ue.landed.additionalTariff + ue.landed.mpf + ue.landed.hmf) * units],
    ["Envío al almacén del marketplace (inbound)", ue.landed.inbound * units],
    ["IVA de importación (recuperable)", ue.landed.importVatRecoverable * units],
  ];
  const breakdown = breakdownLocal.filter(([, v]) => v > 0).map(([concept, local]) => ({ concept, local: r2(local), eur: r2(toEur(local)) }));
  const spentEur = toEur(lotCashLocal) + oneOffsEur;

  const sectorCount = new Map<string, number>();
  for (const x of input.candidates) if (!x.duplicate && !policy.excludedStages.includes(x.stage)) { const sec = sectorOf(x.category); sectorCount.set(sec, (sectorCount.get(sec) ?? 0) + 1); }
  const desk = launchDesk({
    candidate: c, sector: sectorOf(cand.category), pipelineSectors: [...sectorCount].map(([sector, products]) => ({ sector, products })),
    units, ue, currency, region: profile.region,
    days: { po, shipped, arrival, onSale, negotiation: t.samplesDays + t.sampleReviewDays, inspection: shipped - t.inspectionDays },
    scenarios: scenarios.map((x) => ({ key: x.key, label: x.label, profitEur: x.eur.profit })),
    moq: c.sourcing.moq, budgetEur: input.budget.productEur,
    trademark: tm ? { office: tm.office, feeEur: r2(convert(tm.amount, tm.currency as Currency, "EUR", c.fx)) } : null,
  });

  const conditions: string[] = [];
  if (!moqOk) conditions.push(`El pedido mínimo del proveedor es ${c.sourcing.moq} uds y el presupuesto llega a ${units}: negocia un primer pedido de ${units} uds (habitual pagando algo más por unidad) o sube el presupuesto a ~${eurFmt(input.budget.productEur * (c.sourcing.moq / units))}.`);
  if (cons.profit < 0) conditions.push(`En el escenario conservador el lote pierde ${eurFmt(-cons.eur.profit)}: lanza solo si aceptas ese riesgo o mejora el coste o el precio.`);
  if (base.paybackDay === null || base.paybackDay > policy.success.maxPaybackDays) conditions.push(`En el escenario base no se recupera la caja en ${policy.success.maxPaybackDays} días.`);
  if (overCap) conditions.push(`El PPC del escenario base (${eurFmt(base.eur.ppcSpend)}) supera el tope que pusiste (${eurFmt(ppcCap!)}): con menos PPC el lanzamiento será más lento.`);
  if (cand.team?.vetoed) conditions.push(`El equipo lo veta: ${cand.team.reasons.join(" · ")}`);
  else if (cand.team && !cand.team.reviewed) conditions.push("El equipo completo (Jarvis, los 2 Heads y los 6 agentes) aún no ha revisado su última evaluación: el Director lo ha encargado al piloto automático.");
  else if (cand.team?.proposal === "HOLD") conditions.push("Jarvis pide más datos antes de invertir (ver su propuesta).");
  if (cand.topGate !== null) conditions.push(cand.topGate === undefined ? "El Top 5 de hoy aún no está calculado: el CEO delegado no aprobará la inversión hasta que lo esté." : `No supera el filtro del Top 5 «${cand.topGate}»: el CEO delegado no lo aprobará.`);
  for (const b of desk.blockers) conditions.push(`Mesa de lanzamiento · ${b}`);

  const checks = [
    { label: `ROI tras publicidad ≥ ${pct(policy.success.minRoi)} (base)`, ok: base.roi >= policy.success.minRoi, value: pct(base.roi) },
    { label: `Caja recuperada en ≤ ${policy.success.maxPaybackDays} días (base)`, ok: base.paybackDay !== null && base.paybackDay <= policy.success.maxPaybackDays, value: base.paybackDay === null ? "no se recupera" : `día ${base.paybackDay} (${base.paybackDate})` },
    { label: "Sin pérdidas en el escenario conservador", ok: cons.profit >= 0, value: eurFmt(cons.eur.profit) },
    { label: "Supera todos los filtros del Top 5", ok: cand.topGate === null, value: cand.topGate === null ? "sí" : cand.topGate ?? "sin calcular" },
  ];

  const why = [
    `Gatekeeper ${cand.verdict} ${cand.totalScore.toFixed(1).replace(".", ",")}/100${cand.topGate === null ? " y supera todos los filtros del Top 5" : ""}.`,
    `Margen neto ${pct(ue.netMargin)} y ROI ${pct(ue.roi)} por unidad con un lote de ${units} uds (coste aterrizado ${r2(ue.landed.total)} ${currency}).`,
    `Aguanta ${Math.round(cand.robustness * 100)} % de los escenarios de estrés; soporta una bajada de precio del ${pct(cand.priceCushion)} y una subida de coste del ${pct(cand.costCushion)}.`,
    `Conservador: ${cons.profit >= 0 ? `gana ${eurFmt(cons.eur.profit)}` : `pierde ${eurFmt(-cons.eur.profit)}`} · base: ${eurFmt(base.eur.profit)} (ROI ${pct(base.roi)}).`,
    ...(cand.team?.reviewed && !cand.team.vetoed ? [`El equipo lo revisó sin vetos: Jarvis propone ${({ APPROVE: "aprobar", REJECT: "descartar", HOLD: "pedir más datos" } as const)[cand.team.proposal!]}.`] : []),
  ];

  const eurOf = (local: number) => r2(toEur(local));
  const d = (day: number) => addDays(input.date, day);
  const l = ue.landed;
  const steps: PlanStep[] = [
    { day: 0, date: d(0), step: "Pedir presupuesto a 3 fábricas y muestras", owner: "SISTEMA", kind: "AUTO", costEur: null,
      detail: `El Agente Sourcing prepara la petición (medidas, ${units} uds, FOB, etiquetado FBA, certificados) con las fábricas del radar.` },
    { day: 0, date: d(0), step: "Pagar las muestras", owner: "CEO", kind: "PAGO", costEur: policy.productOneOffs.find((o) => o.key === "samples")?.eur ?? null,
      detail: "Envío exprés; pide la misma muestra que irá en producción (material, caja, etiqueta)." },
    ...(extras.length ? [{ day: 0, date: d(0), step: "Registrar la marca y pedir los códigos de barras", owner: "CEO" as const, kind: "TRAMITE" as const, costEur: extras.find((x) => x.concept.includes("marca"))?.eur ?? null,
      detail: `Después de la búsqueda del nombre (Agente de Marca). ${tm ? `Solicitud en la ${tm.office}: con el número de solicitud ya se puede entrar en Brand Registry de Amazon (contenido A+, protección del listing). ` : "La solicitud de marca ya permite entrar en Brand Registry. "}Códigos de barras GS1 para cada variante (aparte, según el plan de GS1 que elijas).` }] : []),
    { day: t.samplesDays + t.sampleReviewDays, date: d(t.samplesDays + t.sampleReviewDays), step: "Validar las muestras", owner: "SISTEMA", kind: "REVISION", costEur: null,
      detail: "Compliance revisa certificados; se comprueban medidas, peso y los defectos que citan las reseñas 1-3★ de la competencia." },
    { day: po, date: d(po), step: "Orden de compra y depósito al proveedor", owner: "CEO", kind: "PAGO", costEur: eurOf(policy.depositShare * l.goods * units),
      detail: `Depósito del ${Math.round(policy.depositShare * 100)} % de ${units} uds. Usa Trade Assurance o una carta de pago con hitos.` },
    { day: po + 1, date: d(po + 1), step: "Preparar listing, fotos y plan PPC", owner: "SISTEMA", kind: "AUTO", costEur: extras.find((x) => x.concept.includes("Fotos"))?.eur ?? null,
      detail: "El Agente Listing redacta título, bullets y A+; el Media Buyer deja las campañas Auto/Broad/Exact listas. Fotos con la muestra aprobada." },
    { day: shipped - t.inspectionDays, date: d(shipped - t.inspectionDays), step: "Inspección pre-envío", owner: "CEO", kind: "PAGO", costEur: inspectionEur,
      detail: "Empresa externa en la fábrica (AQL): no pagues el saldo sin el informe aprobado." },
    { day: shipped, date: d(shipped), step: "Pagar el saldo y el flete", owner: "CEO", kind: "PAGO", costEur: eurOf(((1 - policy.depositShare) * l.goods + l.prep + l.freight + l.insurance + l.fixedShipmentCosts) * units),
      detail: `Saldo del ${Math.round((1 - policy.depositShare) * 100)} %, etiquetado, flete marítimo, seguro y agente.` },
    { day: arrival, date: d(arrival), step: "Aduana: aranceles e impuestos", owner: "CEO", kind: "PAGO", costEur: eurOf((l.duty + l.additionalTariff + l.mpf + l.hmf + l.inbound + l.importVatRecoverable) * units),
      detail: l.importVatRecoverable > 0 ? `Incluye ${eurFmt(toEur(l.importVatRecoverable * units))} de IVA de importación que se recupera en la declaración (~${policy.importVatRecoveryDays} días).` : "Aranceles, tasas y envío al almacén del marketplace." },
    { day: onSale, date: d(onSale), step: "Publicar el listing y lanzar el PPC", owner: "CEO", kind: "PUBLICAR", costEur: r2(launchBudgetEur),
      detail: `Presupuesto de lanzamiento ${r2(launchDailyBudget)} ${currency}/día durante ${policy.ppc.launchDays} días (puja máxima ${r2(maxBid)} ${currency}; ACOS objetivo ${pct(targetAcos)}).` },
    { day: onSale + policy.ppc.launchDays, date: d(onSale + policy.ppc.launchDays), step: "Revisión de los 30 días", owner: "SISTEMA", kind: "REVISION", costEur: null,
      detail: "Lectura de ventas y publicidad reales frente a los KPI; el Director recalcula el plan con los datos reales." },
    ...(reorder.day !== null ? [{ day: reorder.day, date: reorder.date!, step: "Decidir y pagar el segundo lote", owner: "CEO" as const, kind: "PAGO" as const, costEur: null,
      detail: `${reorder.note} Se paga con la caja que ya ha devuelto el primero.` }] : []),
  ];
  for (const x of desk.steps) steps.push({ agent: x.agent, day: x.day, date: d(x.day), step: x.step, owner: x.owner, kind: x.kind, costEur: x.costEur, detail: x.detail });
  const actions = steps.sort((a, b) => a.day - b.day);

  const kpis = [
    { when: `${policy.ppc.launchDays} días tras el lanzamiento`, metric: "Unidades al día", target: `≥ ${r2(cons.dailyUnits * policy.sales.rampFactor)} (ritmo del conservador en rampa)`, ifNot: "Revisar precio, fotos y título; no subir pujas a ciegas." },
    { when: "Cada semana", metric: "ACOS", target: `≤ ${pct(ue.breakEvenAcos)} (equilibrio); objetivo ${pct(targetAcos)}`, ifNot: "14 días por encima del equilibrio → bajar pujas y pausar keywords sin ventas." },
    { when: "Cada semana", metric: "Conversión PPC", target: `≥ ${pct(cvr * 0.6)} (60 % de la prevista ${pct(cvr)})`, ifNot: "El listing no convence: precio, imágenes, reseñas; no escalar presupuesto." },
    { when: "60 días tras el lanzamiento", metric: "Unidades al día", target: `≥ ${r2(cons.dailyUnits)} (conservador)`, ifNot: "No reponer: liquidar el lote con promociones y aprender del resultado." },
    { when: "Al agotar el lote", metric: "Beneficio tras publicidad", target: `≥ ${pct(policy.success.minRoi)} sobre lo invertido`, ifNot: "Recalibrar (Aprendizaje) antes del segundo lote." },
  ];

  const risks = [
    ...(!moqOk ? [`MOQ ${c.sourcing.moq} > ${units} uds del presupuesto.`] : []),
    `El presupuesto está en euros y el proveedor cobra en ${c.sourcing.currency}${currency !== "EUR" ? ` y se vende en ${currency}` : ""}: un movimiento del tipo de cambio cambia el número de unidades.`,
    `Muestras, inspección${extras.length ? ", fotos" : ""} y el CPC son referencias (${policy.version}): con los presupuestos reales el plan se recalcula.`,
    ...(cand.weakestMetric ? [`Punto más débil en la evaluación: ${cand.weakestMetric}.`] : []),
    ...(base.sellThroughDays !== null && base.sellThroughDays < policy.ppc.launchDays + 30 ? ["El lote se agota pronto en el escenario base: riesgo de rotura de stock y de perder el posicionamiento ganado con el PPC."] : []),
    ...(cons.sellThroughDays === null ? ["En el conservador el lote no se agota en dos años: almacenaje de larga duración."] : []),
    "Nadie puede garantizar las ventas: el plan dice qué tiene que pasar para ganar y dónde parar si no pasa.",
  ];

  const timeline = [
    { key: "SAMPLES", label: "Muestras", day: 0, endDay: t.samplesDays + t.sampleReviewDays },
    { key: "NEGOTIATION", label: "Negociación y orden de compra", day: t.samplesDays + t.sampleReviewDays, endDay: po },
    { key: "PRODUCTION", label: "Producción", day: po, endDay: shipped },
    { key: "SEA", label: c.sourcing.incoterm === "DDP" ? "Transporte puerta a puerta (DDP)" : "Transporte marítimo y aduana", day: shipped, endDay: arrival },
    { key: "RECEIVING", label: "Recepción en el almacén", day: arrival, endDay: onSale },
    { key: "LAUNCH", label: "Lanzamiento con PPC", day: onSale, endDay: onSale + policy.ppc.launchDays },
    ...(base.sellThroughDays !== null ? [{ key: "SELL", label: "Venta del lote (base)", day: onSale + policy.ppc.launchDays, endDay: onSale + base.sellThroughDays }] : []),
  ].map((x) => ({ ...x, date: d(x.day), endDate: d(x.endDay) }));

  return {
    productId: cand.productId, name: cand.name, category: cand.category, marketplace: c.primaryMarketplace, currency, perEur: r4(perEur),
    totalScore: cand.totalScore, qualifiedTop5: cand.topGate === null, team: cand.team ?? null, why, conditions,
    lot: {
      units, moq: c.sourcing.moq, moqOk, landedPerUnit: r2(ue.landed.total), cashPerUnit: r2(cashPerUnit(ue)), breakdown, oneOffs,
      reserveEur: r2(reserveEur), spentEur: r2(spentEur), leftoverEur: r2(input.budget.productEur - spentEur),
      importVatRecoverableEur: r2(toEur(ue.landed.importVatRecoverable * units)),
    },
    unit: { price: r2(ue.grossPrice), netRevenue: r2(ue.netRevenue), netProfit: r2(ue.netProfit), netMargin: r4(ue.netMargin), roi: r4(ue.roi), breakEvenAcos: r4(ue.breakEvenAcos) },
    ppc: {
      cpc: r2(cpc), conversionRate: cvr, costPerOrder: r2(costPerOrder), targetAcos: r4(targetAcos), expectedAcos: r4(costPerOrder / ue.grossPrice), maxBid: r2(maxBid),
      launchDays: policy.ppc.launchDays, launchDailyBudget: r2(launchDailyBudget), launchBudgetEur: r2(launchBudgetEur), steadyTacos: policy.ppc.steadyTacos,
      totalBaseEur: base.eur.ppcSpend, capEur: ppcCap, overCap,
      split: [{ type: "AUTO", share: 0.2 }, { type: "BROAD", share: 0.3 }, { type: "EXACT", share: 0.5 }].map((x) => ({ ...x, dailyBudget: r2(launchDailyBudget * x.share) })),
    },
    launchExtras: extras,
    desk,
    investment: { productEur: r2(input.budget.productEur), ppcEur: base.eur.ppcSpend, launchExtrasEur: r2(extrasEur), totalEur: r2(input.budget.productEur + base.eur.ppcSpend + extrasEur) },
    timeline,
    scenarios,
    breakEven: {
      units: Number.isFinite(beUnits) ? beUnits : units * 10, shareOfLot: Number.isFinite(beUnits) ? r4(beUnits / units) : 10,
      dailyUnitsNeeded: Number.isFinite(beUnits) && window > 0 ? r2(beUnits / window) : null,
    },
    reorder,
    actions,
    kpis,
    risks,
    success: {
      definition: `Éxito = el lote se vende, recupera toda la caja en ≤ ${policy.success.maxPaybackDays} días y deja ≥ ${pct(policy.success.minRoi)} de beneficio tras publicidad sobre todo lo invertido, sin pérdidas en el escenario conservador.`,
      met: checks.every((x) => x.ok),
      checks,
    },
  };
}

/** The Director's plan: the best product for the budget, its project plan and the alternatives. */
export function directorPlan(input: DirectorInput, policy: DirectorPolicy = DIRECTOR_POLICY): DirectorPlan {
  if (!(input.budget.productEur > 0)) throw new DirectorPlanError("El presupuesto de producto debe ser mayor que 0.");
  const mission = `Misión del Director: que la inversión de ${eurFmt(input.budget.productEur)} en producto (más el PPC aparte)${policy.targetMarketplace ? `, vendiendo en ${marketplaceLabel(policy.targetMarketplace)}` : ""}, sea un éxito: elegir el producto que mejor aguanta el caso malo, comprar el lote que cabe, lanzarlo con un plan de fechas y cifras y corregir a tiempo con los KPI.`;
  const skipped: DirectorPlan["skipped"] = [];
  const eligible = input.candidates.filter((c) => {
    const reason = policy.excludedStages.includes(c.stage) ? `Etapa ${c.stage}.`
      : c.duplicate ? "Duplicado de otro producto del pipeline."
      : c.verdict !== "PASS" ? `Gatekeeper ${c.verdict}: solo se invierte en PASS.` : null;
    if (reason) skipped.push({ productId: c.productId, name: c.name, reason });
    return reason === null;
  });
  const plans: ProjectPlan[] = [];
  for (const c of eligible) {
    try { plans.push(planProject(c, input, policy)); }
    catch (e) {
      if (!(e instanceof DirectorPlanError)) throw e;
      skipped.push({ productId: c.productId, name: c.name, reason: e.message });
    }
  }
  const cons = (p: ProjectPlan) => p.scenarios.find((s) => s.key === "CONSERVADOR")!;
  const baseOf = (p: ProjectPlan) => p.scenarios.find((s) => s.key === "BASE")!;
  // a team veto, a blocking launch desk (a certificate not feasible, a trademark conflict, no tariff cushion) or the risk control sends it to the back
  const vetoed = (p: ProjectPlan) => Number((p.team?.vetoed ?? false) || p.desk.status === "BLOQUEA" || p.rigor?.status === "BLOQUEA" || p.prudence?.status === "BLOQUEA");
  const rank = (a: ProjectPlan, b: ProjectPlan) =>
    vetoed(a) - vetoed(b)
    || Number(b.qualifiedTop5) - Number(a.qualifiedTop5)
    || Number(b.lot.moqOk) - Number(a.lot.moqOk)
    || cons(b).roi - cons(a).roi
    || b.totalScore - a.totalScore
    || a.productId.localeCompare(b.productId);
  plans.sort(rank);
  // strict risk control: every number of each plan pushed against the bad case (the grid only on the best few: 128 plans each)
  const candOf = new Map(eligible.map((c) => [c.productId, c]));
  const moneyOf = (p: ProjectPlan): PlanMoney => ({
    investmentEur: p.investment.totalEur, scenarios: p.scenarios.map((x) => ({ key: x.key, profitEur: x.eur.profit })),
    basePaybackDay: baseOf(p).paybackDay, ppc: { cpc: p.ppc.cpc, conversionRate: p.ppc.conversionRate, price: p.unit.price, breakEvenAcos: p.unit.breakEvenAcos },
  });
  plans.forEach((p, i) => {
    const cand = candOf.get(p.productId)!;
    p.rigor = rigorReview({
      candidate: cand.input, marketplace: p.marketplace as MarketplaceId, plan: moneyOf(p),
      replan: (c, salesFactor) => moneyOf(planProject({ ...cand, input: { ...c, signals: { ...c.signals, monthlyUnits: c.signals.monthlyUnits * salesFactor } } }, input, policy)),
      priceBiasKnown: input.priceBias !== undefined && input.priceBias !== null, supplierQuotes: input.supplierQuotes?.[p.productId] ?? 0,
      grid: i < RIGOR_POLICY.gridCandidates,
    });
    for (const b of p.rigor.blockers) p.conditions.push(`Control de riesgo · ${b}`);
    for (const w of p.rigor.warnings) p.conditions.push(`Control de riesgo · ${w}`);
    p.success.checks.push({ label: "Supera el control de riesgo (estrés de todos los números)", ok: p.rigor.status !== "BLOQUEA", value: p.rigor.status === "OK" ? "aprobado" : p.rigor.status === "ATENCION" ? "con avisos" : "bloquea" });
    p.success.met = p.success.checks.every((x) => x.ok);
  });
  plans.sort(rank);
  // prudence (CEO, 2026-12-21: «poco riesgo al principio»): the best candidate is simulated in hundreds of futures; if its tail risk
  // does not fit what the company accepts to lose, the next one is simulated (at most `candidates` + 2 rounds)
  const planBudget = (productEur?: number) => ({ ...input, allowUnitLoss: true, budget: { ...input.budget, productEur: productEur ?? input.budget.productEur } });
  for (let round = 0; round < PRUDENCE_POLICY.candidates + 2 && plans[0] && !plans[0].prudence; round++) {
    const p = plans[0];
    const cand = candOf.get(p.productId)!;
    const mp = p.marketplace as MarketplaceId;
    const moneyFor = (c: CandidateInput, salesFactor: number, productEur?: number) => {
      const q = planProject({ ...cand, input: { ...c, signals: { ...c.signals, monthlyUnits: c.signals.monthlyUnits * salesFactor } } }, planBudget(productEur), policy);
      const b = baseOf(q);
      return { investmentEur: q.investment.totalEur, profitEur: b.eur.profit, paybackDay: b.paybackDay, units: q.lot.units };
    };
    const b = baseOf(p);
    p.prudence = prudenceReview({
      seed: `${p.productId}|${input.date}|${mp}`, candidate: cand.input, marketplace: mp, productBudgetEur: input.budget.productEur, maxLossEur: input.budget.maxLossEur,
      full: { investmentEur: p.investment.totalEur, profitEur: b.eur.profit, paybackDay: b.paybackDay, units: p.lot.units },
      conservativeDailyUnits: cons(p).dailyUnits, maxPaybackDays: policy.success.maxPaybackDays,
      replan: moneyFor, budgetForUnits: (c, units) => budgetForUnits(c, units, mp, policy),
    });
    for (const x of p.prudence.blockers) p.conditions.push(`Prudencia · ${x}`);
    for (const x of p.prudence.warnings) p.conditions.push(`Prudencia · ${x}`);
    p.success.checks.push({ label: "El riesgo de cola cabe en lo que la empresa acepta perder (prudencia)", ok: p.prudence.status !== "BLOQUEA", value: `${Math.round((p.prudence.test ?? p.prudence.full).cvarEur)} € de ${Math.round(p.prudence.appetite.maxLossEur)} €` });
    p.success.met = p.success.checks.every((x) => x.ok);
    const stage1 = p.prudence.stages[0]!;
    if (p.prudence.test) {
      const po = p.timeline.find((x) => x.key === "NEGOTIATION")?.endDay ?? 0;
      const onSale = p.timeline.find((x) => x.key === "LAUNCH")?.day ?? po;
      const read = onSale + PRUDENCE_POLICY.testLot.readAfterDays;
      p.actions.push(
        { agent: "Prudencia", day: po, date: addDays(input.date, po), step: `Etapa 1: pedir solo el lote de prueba (${stage1.units} uds)`, owner: "CEO", kind: "PAGO", costEur: stage1.investmentEur, detail: stage1.release },
        { agent: "Prudencia", day: read, date: addDays(input.date, read), step: `Etapa 2: decidir el lote completo (${p.prudence.stages[1]!.units} uds)`, owner: "SISTEMA", kind: "REVISION", costEur: null, detail: p.prudence.stages[1]!.release },
      );
      p.actions.sort((x, y) => x.day - y.day);
    }
    plans.sort(rank);
  }
  const chosen = plans[0] ?? null;
  const alternatives = plans.slice(1, 1 + policy.alternatives).map((p) => ({
    productId: p.productId, name: p.name, qualifiedTop5: p.qualifiedTop5, units: p.lot.units, moqOk: p.lot.moqOk,
    conservativeRoi: cons(p).roi, baseRoi: baseOf(p).roi, paybackDate: baseOf(p).paybackDate,
    reason: p.team?.vetoed ? `Vetado por el equipo: ${p.team.reasons[0]}` : p.rigor?.status === "BLOQUEA" ? `Bloqueado por el control de riesgo: ${p.rigor.blockers[0]}` : p.prudence?.status === "BLOQUEA" ? `Bloqueado por prudencia: ${p.prudence.blockers[0]}` : p.desk.status === "BLOQUEA" ? `Bloqueado por la mesa de lanzamiento: ${p.desk.blockers[0]}` : !p.qualifiedTop5 ? "No supera todos los filtros del Top 5." : !p.lot.moqOk ? `MOQ ${p.lot.moq} > ${p.lot.units} uds.` : `Conservador ${pct(cons(p).roi)} frente a ${pct(cons(chosen!).roi)} del elegido.`,
  }));

  let status: DirectorStatus;
  let headline: string;
  if (!chosen) {
    status = "SIN_CANDIDATOS";
    headline = eligible.length
      ? "Ningún producto PASS se puede planificar con este presupuesto (motivos abajo)."
      : "Aún no hay productos con PASS del Gatekeeper: el Director no invierte en productos sin validar. El piloto automático sigue investigando.";
  } else {
    const b = baseOf(chosen);
    const money = `${chosen.lot.units} uds de «${chosen.name}» (${chosen.marketplace}) · base: ${eurFmt(b.eur.profit)} de beneficio tras PPC, caja recuperada ${b.paybackDate ?? "—"}`;
    if (!chosen.team?.vetoed && chosen.rigor?.status !== "BLOQUEA" && chosen.prudence?.status === "BLOQUEA") { status = "ESPERAR"; headline = `Esperar: ningún candidato cabe en el riesgo que la empresa acepta (${chosen.prudence.blockers[0]}). Borrador: ${money}.`; }
    else if (!chosen.team?.vetoed && chosen.rigor?.status === "BLOQUEA") { status = "ESPERAR"; headline = `Esperar: el control de riesgo bloquea todos los candidatos planificables (${chosen.rigor.blockers[0]}). Borrador: ${money}.`; }
    else if (!chosen.team?.vetoed && chosen.desk.status === "BLOQUEA") { status = "ESPERAR"; headline = `Esperar: la mesa de lanzamiento bloquea todos los candidatos planificables (${chosen.desk.blockers[0]}). Borrador: ${money}.`; }
    else if (chosen.team?.vetoed) { status = "ESPERAR"; headline = `Esperar: el equipo veta todos los candidatos planificables (${chosen.team.reasons[0]}). Borrador: ${money}.`; }
    else if (!chosen.qualifiedTop5) { status = "ESPERAR"; headline = `Esperar: el mejor candidato aún no supera todos los filtros del Top 5. Borrador: ${money}.`; }
    else if (chosen.conditions.length) { status = "CONDICIONAL"; headline = `Invertir con condiciones (${chosen.conditions.length}): ${money}.`; }
    else { status = "LISTO"; headline = `Listo para invertir: ${money}.`; }
  }
  return { policyVersion: policy.version, date: input.date, status, headline, mission, budget: input.budget, chosen, alternatives, skipped, considered: input.candidates.length };
}

/** Lines for the daily report / CLI. */
export function directorLines(p: DirectorPlan): string[] {
  const lines = [`Director de Proyecto (${p.date}): ${p.headline}`];
  const c = p.chosen;
  if (!c) return lines;
  const b = c.scenarios.find((s) => s.key === "BASE")!;
  lines.push(`Inversión: ${eurFmt(c.investment.productEur)} producto + ${eurFmt(c.investment.ppcEur)} PPC (base) + ${eurFmt(c.investment.launchExtrasEur)} lanzamiento = ${eurFmt(c.investment.totalEur)}.`);
  lines.push(`Lanzamiento ${c.timeline.find((x) => x.key === "LAUNCH")?.date} · lote agotado ${b.soldOutDate ?? "—"} · caja recuperada ${b.paybackDate ?? "—"}.`);
  for (const s of c.scenarios) lines.push(`  ${s.label}: beneficio ${eurFmt(s.eur.profit)} (ROI ${pct(s.roi)}), caja máxima ${eurFmt(s.eur.peakCashNeed)}.`);
  for (const x of c.conditions) lines.push(`  Condición: ${x}`);
  if (c.rigor) {
    lines.push(c.rigor.headline);
    for (const a of c.rigor.advice.slice(0, 3)) lines.push(`  Asegurar: ${a}`);
  }
  lines.push(...prudenceLines(c.prudence));
  if (c.desk) {
    lines.push(c.desk.headline);
    const after = c.desk.tax.afterTax.find((a) => a.key === "BASE");
    if (after) lines.push(`  Después de impuestos (${Math.round(c.desk.tax.rate * 100)} % de referencia): base ${eurFmt(after.afterTaxEur)}.`);
  }
  return lines;
}
