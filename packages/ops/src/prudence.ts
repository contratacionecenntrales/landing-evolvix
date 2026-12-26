/**
 * Prudencia del Director · probabilidad de éxito, riesgo de cola e inversión por etapas (política `evolvix-prudence-2026.12`).
 *
 * The CEO (2026-12-21): «poco riesgo al principio, ya que nos jugamos la estabilidad de la empresa». Nobody can guarantee a
 * launch. What a prudent investor does — and what this file does — is:
 *
 * 1. **Probability, not three fixed scenarios (Monte Carlo)**: the whole project plan (the Director's own `planProject`, injected)
 *    is recomputed in N futures. Each future draws the seven drivers that move the money (price, factory cost, freight, duty,
 *    sales pace, CPC, PPC conversion) from a triangular distribution (min · most likely · max, versioned below and deliberately
 *    skewed against us). The draws use **Latin hypercube sampling** (every stratum of every driver is visited once: far fewer
 *    futures for the same precision) from a seeded generator (mulberry32 on a hash of the product and the date): no
 *    `Math.random`, the same plan always gives the same futures.
 * 2. **Tail risk (CVaR 95 %, the method of risk desks)**: the expected loss in the worst 5 % of futures. It has to fit what the
 *    company can afford to lose (by default 20 % of the product budget: 1.200 € of 6.000 €; the CEO sets his own figure).
 * 3. **Staged investment**: the first money buys a **test lot** (≈ 45 days of the conservative pace, 100–300 units, paying a
 *    small-order surcharge on the factory price). Only if the test lot meets its KPIs at 30 days is the rest of the budget
 *    released for the full lot. The capital at risk is the test lot's, not the whole budget.
 *
 * Blocks (the Director plans the next product): the test lot's CVaR above the loss ceiling, or more than 20 % of the full lot's
 * futures losing money. Watches: P(loss) above 10 %, P(ROI ≥ 30 %) under 50 %. Pure and deterministic; no clock, no I/O.
 * Limits: the drivers are drawn independently (a price war and slow sales often come together: the worst case of the risk control
 * covers that), and the distributions are references until real launches replace them (calibration).
 */
import type { CandidateInput, MarketplaceId } from "@evolvix/gatekeeper";

export type PrudenceDriverKey = "PRICE" | "UNIT_COST" | "FREIGHT" | "DUTY" | "SALES" | "CPC" | "CVR";

export const PRUDENCE_POLICY = {
  version: "evolvix-prudence-2026.12",
  /** Futures per lot. Latin hypercube: ~400 give P(loss) within ±2 pp. */
  simulations: 400,
  /** Monte Carlo runs on the best candidates after the risk control (each costs 2 × simulations plans). */
  candidates: 2,
  /** Triangular distributions (multiplier on the plan's value; DUTY in extra percentage points). Skewed against us on purpose. */
  drivers: [
    { key: "PRICE", label: "Precio de venta", min: 0.85, mode: 1, max: 1.03 },
    { key: "UNIT_COST", label: "Coste de fábrica", min: 0.97, mode: 1, max: 1.2 },
    { key: "FREIGHT", label: "Flete y costes del envío", min: 0.85, mode: 1, max: 1.8 },
    { key: "DUTY", label: "Arancel (puntos extra)", min: 0, mode: 0, max: 0.15 },
    { key: "SALES", label: "Ritmo de ventas", min: 0.35, mode: 0.9, max: 1.4 },
    { key: "CPC", label: "CPC", min: 0.85, mode: 1, max: 1.5 },
    { key: "CVR", label: "Conversión PPC", min: 0.6, mode: 0.95, max: 1.15 },
  ] as ReadonlyArray<{ key: PrudenceDriverKey; label: string; min: number; mode: number; max: number }>,
  /**
   * A first launch can simply not sell (the listing does not convert, a stronger rival arrives): in this share of the futures the
   * sales pace falls to 5–25 % of the plan and what is not sold within the horizon is lost. Reference for a launch without proof of
   * demand; the real launches replace it (calibration). This is the risk the test lot protects against.
   */
  flop: { probability: 0.15, minSalesFactor: 0.05, maxSalesFactor: 0.25 },
  /** Risk appetite while the company is starting (CEO, 2026-12-21). */
  appetite: {
    stage: "INICIO",
    label: "Poco riesgo: está en juego la estabilidad de la empresa",
    /** Most the company accepts to lose in the bad tail, as a share of the product budget (overridden by the CEO's own figure). */
    maxLossShareOfBudget: 0.2,
    /** Tail: expected loss of the worst (1 − level) of the futures. */
    cvarLevel: 0.95,
    /** Full lot: share of futures losing money. */
    warnLossProbability: 0.1,
    blockLossProbability: 0.2,
    /** Full lot: share of futures reaching the Director's target ROI. */
    targetRoi: 0.3,
    warnTargetProbability: 0.5,
    /** Share of futures recovering the cash within the Director's payback limit (the company's stability is its cash). */
    warnPaybackProbability: 0.8,
  },
  testLot: {
    /** Days of the conservative pace the test lot covers (enough to read 30 days of real sales and decide). */
    days: 45,
    minUnits: 100,
    maxUnits: 300,
    /** Factories charge more for a small first order (reference; the real quote replaces it). */
    smallOrderSurcharge: 0.15,
    /** A test lot travels by air (no sea container's fixed costs): reference rate per chargeable kg in USD, the forwarder's quote replaces it. */
    freight: { mode: "AIR", ratePerKg: 7, currency: "USD", transitDays: 10, fixedCostPerShipment: 250, insuranceRate: 0.004 },
    /** Read the test lot this many days after launch before releasing the rest. */
    readAfterDays: 30,
  },
} as const;
export type PrudencePolicy = typeof PRUDENCE_POLICY;
export type PrudenceStatus = "OK" | "ATENCION" | "BLOQUEA";

/** What the simulation needs from a plan (a slice of the Director's ProjectPlan). */
export interface PrudencePlanMoney {
  investmentEur: number;
  /** Base-scenario profit after ads (EUR). */
  profitEur: number;
  /** Base scenario: day the cash is back (null = not within the horizon). */
  paybackDay: number | null;
  units: number;
}

export interface LotRisk {
  units: number;
  investmentEur: number;
  simulations: number;
  /** Futures that could not be planned (they lose money on every unit): counted as losing everything invested. */
  unplannable: number;
  meanProfitEur: number;
  p5Eur: number;
  p50Eur: number;
  p95Eur: number;
  /** Share of futures with a loss. */
  lossProbability: number;
  /** Share of futures with ROI ≥ the target. */
  targetProbability: number;
  /** Loss at the 5th percentile (0 if even that future makes money). */
  varEur: number;
  /** Expected loss of the worst 5 % of futures (0 if they make money on average). */
  cvarEur: number;
  /** Share of futures recovering the cash within the plan's payback limit. */
  paybackProbability: number;
  /** Histogram of profit (EUR), 12 equal bins between p1 and p99. */
  histogram: Array<{ fromEur: number; toEur: number; count: number }>;
  /** Drivers ranked by how much they move the profit (rank correlation with the profit). */
  sensitivity: Array<{ key: PrudenceDriverKey; label: string; correlation: number }>;
}

export interface PrudenceReport {
  policyVersion: string;
  status: PrudenceStatus;
  headline: string;
  appetite: { stage: string; label: string; maxLossEur: number; source: "CEO" | "POLITICA" };
  full: LotRisk;
  test: LotRisk | null;
  stages: Array<{ stage: 1 | 2; label: string; units: number; investmentEur: number; capitalAtRiskEur: number; release: string }>;
  /** Why the plan is or is not staged. */
  notes: string[];
  blockers: string[];
  warnings: string[];
  method: string[];
}

export interface PrudenceInput {
  /** Seed material: the same product and date always give the same futures. */
  seed: string;
  candidate: CandidateInput;
  marketplace: MarketplaceId;
  productBudgetEur: number;
  /** The CEO's own loss ceiling (EUR); null/undefined = the policy's share of the budget. */
  maxLossEur?: number | null;
  /** The full plan as computed. */
  full: PrudencePlanMoney;
  /** Base-scenario daily units of the conservative scenario (sizes the test lot). */
  conservativeDailyUnits: number;
  /** Payback limit of the Director's success definition (days). */
  maxPaybackDays: number;
  /** Recomputes the plan with a changed candidate, a factor on the sales pace and, for the test lot, a product budget; throws if it cannot be planned. */
  replan: (candidate: CandidateInput, salesFactor: number, productBudgetEur?: number) => PrudencePlanMoney;
  /** Product budget (EUR) a lot of `units` of `candidate` needs (the Director's `budgetForUnits`). */
  budgetForUnits: (candidate: CandidateInput, units: number) => number;
}

const r2 = (x: number) => Math.round(x * 100) / 100;
const r4 = (x: number) => Math.round(x * 10000) / 10000;
const eur = (x: number) => `${x < 0 ? "−" : ""}${String(Math.round(Math.abs(x))).replace(/\B(?=(\d{3})+(?!\d))/g, ".")} €`;
const pct = (x: number) => `${(x * 100).toFixed(1).replace(".", ",")} %`;

/** FNV-1a 32-bit hash of a string (seed material). */
export function hashSeed(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

/** mulberry32: a small, well-tested seeded generator in [0, 1). Deterministic: the seed decides every number. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Inverse CDF of a triangular distribution. */
export function triangular(u: number, min: number, mode: number, max: number): number {
  if (max <= min) return min;
  const f = (mode - min) / (max - min);
  return u < f ? min + Math.sqrt(u * (max - min) * (mode - min)) : max - Math.sqrt((1 - u) * (max - min) * (max - mode));
}

/** Latin hypercube: n points in [0,1)^d, one per stratum in every dimension, shuffled independently (seeded). */
export function latinHypercube(n: number, d: number, rand: () => number): number[][] {
  const out = Array.from({ length: n }, () => new Array<number>(d).fill(0));
  for (let j = 0; j < d; j++) {
    const perm = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) { const k = Math.floor(rand() * (i + 1)); [perm[i], perm[k]] = [perm[k]!, perm[i]!]; }
    for (let i = 0; i < n; i++) out[i]![j] = (perm[i]! + rand()) / n;
  }
  return out;
}

/** The candidate with a drawn future (sales are applied by the caller as a pace factor). */
export function applyDraw(c: CandidateInput, marketplace: MarketplaceId, draw: Readonly<Record<PrudenceDriverKey, number>>): { candidate: CandidateInput; salesFactor: number } {
  let out: CandidateInput = {
    ...c,
    markets: c.markets.map((m) => m.marketplace !== marketplace ? m : { ...m, sellingPrice: m.sellingPrice * draw.PRICE, additionalTariffRate: m.additionalTariffRate + draw.DUTY }),
    sourcing: { ...c.sourcing, unitCost: c.sourcing.unitCost * draw.UNIT_COST },
    signals: { ...c.signals, ppcConversionRate: c.signals.ppcConversionRate * draw.CVR, keywords: c.signals.keywords.map((k) => ({ ...k, cpc: k.cpc * draw.CPC })) },
  };
  const f = out.sourcing.freight;
  if (f) {
    out = { ...out, sourcing: { ...out.sourcing, freight: {
      ...f,
      ...(f.ratePerCbm !== undefined ? { ratePerCbm: f.ratePerCbm * draw.FREIGHT } : {}),
      ...(f.ratePerKg !== undefined ? { ratePerKg: f.ratePerKg * draw.FREIGHT } : {}),
      fixedCostPerShipment: f.fixedCostPerShipment * draw.FREIGHT,
    } } };
  }
  return { candidate: out, salesFactor: draw.SALES };
}

function quantile(sorted: number[], q: number): number {
  if (!sorted.length) return 0;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo);
}

/** Spearman rank correlation (ties by average rank). */
function spearman(x: number[], y: number[]): number {
  const rank = (v: number[]) => {
    const idx = v.map((val, i) => ({ val, i })).sort((a, b) => a.val - b.val);
    const r = new Array<number>(v.length);
    for (let i = 0; i < idx.length;) {
      let j = i;
      while (j + 1 < idx.length && idx[j + 1]!.val === idx[i]!.val) j++;
      for (let k = i; k <= j; k++) r[idx[k]!.i] = (i + j) / 2;
      i = j + 1;
    }
    return r;
  };
  const rx = rank(x);
  const ry = rank(y);
  const n = x.length;
  const mx = rx.reduce((s, v) => s + v, 0) / n;
  const my = ry.reduce((s, v) => s + v, 0) / n;
  let num = 0; let dx = 0; let dy = 0;
  for (let i = 0; i < n; i++) { num += (rx[i]! - mx) * (ry[i]! - my); dx += (rx[i]! - mx) ** 2; dy += (ry[i]! - my) ** 2; }
  return dx > 0 && dy > 0 ? num / Math.sqrt(dx * dy) : 0;
}

/** A driver's value for a uniform draw: the sales pace is a mixture (a flop with its probability, else the triangular), stratified on the same draw. */
function salesOrTriangular(d: { key: PrudenceDriverKey; min: number; mode: number; max: number }, u: number, policy: PrudencePolicy): number {
  const f = policy.flop;
  if (d.key !== "SALES" || !(f.probability > 0)) return triangular(u, d.min, d.mode, d.max);
  return u < f.probability
    ? f.minSalesFactor + (u / f.probability) * (f.maxSalesFactor - f.minSalesFactor)
    : triangular((u - f.probability) / (1 - f.probability), d.min, d.mode, d.max);
}

/** N futures of one lot. */
export function simulateLot(
  seed: number, c: CandidateInput, marketplace: MarketplaceId, lot: PrudencePlanMoney, maxPaybackDays: number,
  replan: (candidate: CandidateInput, salesFactor: number) => PrudencePlanMoney, policy: PrudencePolicy = PRUDENCE_POLICY,
): LotRisk {
  const n = Math.max(20, policy.simulations);
  const drivers = policy.drivers;
  const points = latinHypercube(n, drivers.length, seededRandom(seed));
  const profits: number[] = [];
  const rois: number[] = [];
  const draws: number[][] = drivers.map(() => []);
  let unplannable = 0;
  let paid = 0;
  for (const u of points) {
    const draw = Object.fromEntries(drivers.map((d, j) => [d.key, salesOrTriangular(d, u[j]!, policy)])) as Record<PrudenceDriverKey, number>;
    drivers.forEach((d, j) => draws[j]!.push(draw[d.key]));
    const s = applyDraw(c, marketplace, draw);
    let profit: number;
    let invested = lot.investmentEur;
    try {
      const p = replan(s.candidate, s.salesFactor);
      profit = p.profitEur;
      invested = p.investmentEur;
      if (p.paybackDay !== null && p.paybackDay <= maxPaybackDays) paid++;
    } catch {
      unplannable++;
      profit = -lot.investmentEur;
    }
    profits.push(profit);
    rois.push(invested > 0 ? profit / invested : 0);
  }
  const sorted = [...profits].sort((a, b) => a - b);
  const tail = Math.max(1, Math.floor(n * (1 - policy.appetite.cvarLevel)));
  const worst = sorted.slice(0, tail);
  const cvar = Math.max(0, -worst.reduce((s, x) => s + x, 0) / worst.length);
  const p5 = quantile(sorted, 1 - policy.appetite.cvarLevel);
  const lo = quantile(sorted, 0.01);
  const hi = quantile(sorted, 0.99);
  const bins = 12;
  const width = hi > lo ? (hi - lo) / bins : 1;
  const histogram = Array.from({ length: bins }, (_, i) => ({ fromEur: r2(lo + i * width), toEur: r2(lo + (i + 1) * width), count: 0 }));
  for (const x of profits) histogram[Math.min(bins - 1, Math.max(0, Math.floor((x - lo) / width)))]!.count++;
  const sensitivity = drivers.map((d, j) => ({ key: d.key, label: d.label, correlation: r4(spearman(draws[j]!, profits)) }))
    .sort((a, b) => Math.abs(b.correlation) - Math.abs(a.correlation) || a.key.localeCompare(b.key));
  return {
    units: lot.units, investmentEur: r2(lot.investmentEur), simulations: n, unplannable,
    meanProfitEur: r2(profits.reduce((s, x) => s + x, 0) / n),
    p5Eur: r2(p5), p50Eur: r2(quantile(sorted, 0.5)), p95Eur: r2(quantile(sorted, 0.95)),
    lossProbability: r4(profits.filter((x) => x < 0).length / n),
    targetProbability: r4(rois.filter((x) => x >= policy.appetite.targetRoi).length / n),
    varEur: r2(Math.max(0, -p5)), cvarEur: r2(cvar),
    paybackProbability: r4(paid / n), histogram, sensitivity,
  };
}

/** Units of the test lot: ~45 days of the conservative pace, within [min, max] and never more than the full lot. */
export function testLotUnits(conservativeDailyUnits: number, fullUnits: number, policy: PrudencePolicy = PRUDENCE_POLICY): number | null {
  const t = policy.testLot;
  const u = Math.min(t.maxUnits, Math.max(t.minUnits, Math.ceil(conservativeDailyUnits * t.days)));
  // a full lot that is already test-sized needs no stages
  return u >= fullUnits * 0.8 ? null : u;
}

/** The prudence review of one plan. */
export function prudenceReview(input: PrudenceInput, policy: PrudencePolicy = PRUDENCE_POLICY): PrudenceReport {
  const a = policy.appetite;
  const ceo = input.maxLossEur !== null && input.maxLossEur !== undefined && input.maxLossEur >= 0;
  const maxLossEur = r2(ceo ? input.maxLossEur! : input.productBudgetEur * a.maxLossShareOfBudget);
  const seed = hashSeed(`${policy.version}|${input.seed}`);
  const full = simulateLot(seed, input.candidate, input.marketplace, input.full, input.maxPaybackDays, (c, f) => input.replan(c, f), policy);

  let test: LotRisk | null = null;
  const testUnits = testLotUnits(input.conservativeDailyUnits, input.full.units, policy);
  let testNote: string | null = null;
  if (testUnits !== null) {
    // the small first order: negotiated MOQ, a surcharge on the factory price
    const src = input.candidate.sourcing;
    const tc: CandidateInput = { ...input.candidate, sourcing: {
      ...src, moq: testUnits, unitCost: src.unitCost * (1 + policy.testLot.smallOrderSurcharge),
      ...(src.incoterm === "DDP" ? {} : { freight: { ...policy.testLot.freight } }),
    } };
    try {
      const budget = input.budgetForUnits(tc, testUnits);
      const plan = input.replan(tc, 1, budget);
      test = simulateLot(hashSeed(`${policy.version}|test|${input.seed}`), tc, input.marketplace, plan, input.maxPaybackDays, (c, f) => input.replan(c, f, budget), policy);
    } catch (e) {
      testNote = `No se puede planificar un lote de prueba de ${testUnits} uds (${e instanceof Error ? e.message : String(e)}).`;
    }
  }

  const blockers: string[] = [];
  const warnings: string[] = [];
  // stages only pay when the test lot puts less money at risk than the whole lot: fixed shipment costs, the trademark and the
  // launch PPC spread over few units can make a small lot riskier than a big one (then the single lot is the prudent choice)
  if (test && full.cvarEur === 0) {
    testNote = `Sin lote de prueba: el lote completo no pierde dinero ni en el ${Math.round((1 - a.cvarLevel) * 100)} % de futuros peores (el de prueba, con los costes fijos repartidos entre ${test.units} uds, arriesgaría ${eur(test.cvarEur)}).`;
    test = null;
  } else if (test && test.cvarEur >= full.cvarEur) {
    testNote = `Lote de prueba de ${test.units} uds descartado: arriesga más (${eur(test.cvarEur)} en ${Math.round((1 - a.cvarLevel) * 100)} % de futuros peores) que el lote completo (${eur(full.cvarEur)}), porque los costes fijos del envío y del lanzamiento se reparten entre pocas unidades. Para probar barato hace falta un envío sin costes fijos (mensajería o aéreo): pide la cotización al transitario.`;
    test = null;
  }
  const atRisk = test ?? full;
  const tailLabel = `el ${Math.round((1 - a.cvarLevel) * 100)} % de futuros peores`;
  if (atRisk.cvarEur > maxLossEur) {
    blockers.push(`${test ? "Lote de prueba" : "Lote completo"}: en ${tailLabel} pierde de media ${eur(atRisk.cvarEur)}, más de lo que la empresa acepta perder (${eur(maxLossEur)}).`);
  }
  if (full.lossProbability > a.blockLossProbability) blockers.push(`Lote completo: pierde dinero en el ${pct(full.lossProbability)} de los futuros (tope ${pct(a.blockLossProbability)}).`);
  else if (full.lossProbability > a.warnLossProbability) warnings.push(`Lote completo: pierde dinero en el ${pct(full.lossProbability)} de los futuros (aviso desde ${pct(a.warnLossProbability)}): solo con el lote de prueba por delante.`);
  if (full.targetProbability < a.warnTargetProbability) warnings.push(`Lote completo: solo el ${pct(full.targetProbability)} de los futuros llega a un ROI del ${pct(a.targetRoi)} (objetivo ${pct(a.warnTargetProbability)}).`);
  const notes = testNote ? [testNote] : [];
  if (full.paybackProbability < a.warnPaybackProbability) warnings.push(`La caja vuelve a tiempo solo en el ${pct(full.paybackProbability)} de los futuros (objetivo ${pct(a.warnPaybackProbability)}): el dinero puede quedar inmovilizado en stock.`);
  if (full.unplannable > 0) warnings.push(`${full.unplannable} de ${full.simulations} futuros no se pueden ni planificar (pierde en cada unidad): cuentan como pérdida de todo lo invertido.`);

  const status: PrudenceStatus = blockers.length ? "BLOQUEA" : warnings.length ? "ATENCION" : "OK";
  const t = policy.testLot;
  const stages: PrudenceReport["stages"] = test
    ? [
        { stage: 1, label: "Lote de prueba", units: test.units, investmentEur: test.investmentEur, capitalAtRiskEur: test.cvarEur,
          release: `Se compra ya: pedido pequeño (+${Math.round(t.smallOrderSurcharge * 100)} % sobre el precio de fábrica) por avión (referencia ${t.freight.ratePerKg} $/kg y ${t.freight.fixedCostPerShipment} $ fijos; la cotización del transitario la sustituye).` },
        { stage: 2, label: "Lote completo", units: Math.max(0, input.full.units - test.units), investmentEur: r2(Math.max(0, input.full.investmentEur - test.investmentEur)), capitalAtRiskEur: 0,
          release: `Solo si a los ${t.readAfterDays} días del lanzamiento del lote de prueba se cumplen los KPI (unidades al día, ACOS y conversión del plan). Si no, no se compra y se aprende del resultado.` },
      ]
    : [{ stage: 1, label: "Lote único", units: input.full.units, investmentEur: input.full.investmentEur, capitalAtRiskEur: full.cvarEur,
        release: testNote ? "Un solo lote: es el que menos dinero arriesga (ver nota)." : "El lote completo ya es del tamaño de una prueba." }];
  const headline = `Prudencia: ${status === "OK" ? "aprobado" : status === "ATENCION" ? "con avisos" : "bloquea"} · pierde dinero en el ${pct(full.lossProbability)} de ${full.simulations} futuros, ROI ≥ ${pct(a.targetRoi)} en el ${pct(full.targetProbability)}`
    + ` · capital en riesgo ${eur(atRisk.cvarEur)}${test ? " (lote de prueba)" : ""} frente a ${eur(maxLossEur)} aceptables.`;
  return {
    policyVersion: policy.version, status, headline,
    appetite: { stage: a.stage, label: a.label, maxLossEur, source: ceo ? "CEO" : "POLITICA" },
    full, test, stages, notes, blockers, warnings,
    method: [
      `${full.simulations} futuros por lote con muestreo por hipercubo latino (semilla fija: el mismo plan da siempre los mismos futuros).`,
      `En el ${Math.round(policy.flop.probability * 100)} % de los futuros el producto fracasa (vende el ${Math.round(policy.flop.minSalesFactor * 100)}–${Math.round(policy.flop.maxSalesFactor * 100)} % de lo previsto) y lo que no se vende en el horizonte se pierde: es lo que protege el lote de prueba.`,
      `Cada futuro recalcula el plan completo con 7 factores sorteados de distribuciones triangulares sesgadas en contra (${policy.drivers.map((d) => `${d.label.toLowerCase()} ${d.key === "DUTY" ? `+${d.min * 100}…+${d.max * 100} pp` : `×${d.min}…×${d.max}`}`).join("; ")}).`,
      `Riesgo de cola (CVaR ${Math.round(a.cvarLevel * 100)} %): pérdida media del ${Math.round((1 - a.cvarLevel) * 100)} % de futuros peores; debe caber en lo que la empresa acepta perder.`,
      "Los factores se sortean por separado: el caso en que todo va mal a la vez lo cubre el control de riesgo (caso pésimo).",
    ],
  };
}

/** Lines for the daily report / CLI. */
export function prudenceLines(r: PrudenceReport | undefined | null): string[] {
  if (!r) return [];
  const lines = [r.headline];
  for (const s of r.stages) lines.push(`  Etapa ${s.stage} · ${s.label}: ${s.units} uds, ${eur(s.investmentEur)}. ${s.release}`);
  for (const b of r.blockers) lines.push(`  Bloquea: ${b}`);
  return lines;
}
