/**
 * Learning loop (F10·E2): compares what the 12-Point Gatekeeper predicted for the products we launched with
 * what really happened, measures which metrics separate winners from losers, and proposes a new versioned
 * Gatekeeper policy. Pure and deterministic: the same launches, policies and `evaluatedAt` give a
 * byte-identical result. It never applies anything — the CEO decides.
 *
 * Statistics (all on mature launches only):
 * - Discrimination = AUC (Mann-Whitney): probability that a random winner scores higher than a random loser
 *   (ties count ½). 0.5 = chance, 1 = perfect, < 0.5 = the metric points the wrong way.
 * - Forecast bias = mean(actual − predicted); MAE = mean |actual − predicted|.
 * - Shrinkage λ = n / (n + prior): every proposed move is scaled by λ and capped by the policy, so a handful
 *   of launches can only nudge the policy.
 * - Knockouts are only ever tightened by the engine (an optimistic forecast raises the floor); a pessimistic
 *   forecast is reported, never used to relax a knockout on its own.
 */
import { z } from "zod";
import { evaluateCandidate, GatekeeperInputError, parseCandidate } from "../engine.js";
import { sha256 } from "../math/hash.js";
import type { Curve } from "../math/interpolate.js";
import { mean, median, round2, round4 } from "../math/stats.js";
import { assertValidPolicy, DEFAULT_POLICY, type GatekeeperPolicy } from "../policy.js";
import { MARKETPLACES, type CandidateInput, type GatekeeperResult, type MarketplaceId, type MetricId, type Verdict } from "../types.js";
import { CALIBRATION_POLICY, type CalibrationPolicy, type OutcomeClass } from "./policy.js";

// ─── Inputs ───────────────────────────────────────────────────────────────────
export const launchOutcomeSchema = z.object({
  marketplace: z.enum(MARKETPLACES),
  launchedAt: z.string().min(10),
  /** Days of sales the figures cover. */
  observedDays: z.number().int().positive(),
  /** Units sold in the observed window. */
  unitsSold: z.number().nonnegative(),
  /** Average realised consumer price (EU/UK incl. VAT, like the Gatekeeper input). */
  avgSellingPrice: z.number().positive(),
  /** Realised pre-advertising net margin, same definition as the Gatekeeper (profit / revenue net of VAT). */
  netMargin: z.number().min(-5).max(1),
  /** Ad spend / revenue net of VAT over the window. */
  tacos: z.number().min(0).max(5),
  roi: z.number().min(-5).max(50).optional(),
  acos: z.number().min(0).max(5).optional(),
  rating: z.number().min(1).max(5).optional(),
  returnRate: z.number().min(0).max(1).optional(),
  landedCostPerUnit: z.number().positive().optional(),
  discontinued: z.boolean().optional(),
});
export type LaunchOutcome = z.infer<typeof launchOutcomeSchema>;

export interface LaunchRecord {
  /** Stable id (the product id in the pipeline). */
  id: string;
  name?: string;
  /** Candidate input the go decision was based on. */
  input: CandidateInput;
  outcome: LaunchOutcome;
  /** Policy version of the stored evaluation (audit only: the engine re-scores with `basePolicy`). */
  evaluatedPolicyVersion?: string;
}

export interface CalibrationOptions {
  evaluatedAt: Date | string;
  basePolicy?: GatekeeperPolicy;
  policy?: CalibrationPolicy;
  /** Run the out-of-sample check (default true; the folds themselves run without it). */
  crossValidate?: boolean;
}

// ─── Outputs ──────────────────────────────────────────────────────────────────
export interface LaunchAnalysis {
  id: string;
  name: string;
  marketplace: MarketplaceId;
  mature: boolean;
  outcome: OutcomeClass | null;
  outcomeReasons: string[];
  actual: { monthlyUnits: number; marginAfterAds: number; netMargin: number; roi: number | null; acos: number | null; price: number; rating: number | null };
  predicted: { score: number; verdict: Verdict; netMargin: number; roi: number; price: number; expectedAcos: number | null; topSellerMonthlyUnits: number; returnRate: number; landedCost: number };
  errors: { netMargin: number; roi: number | null };
  evaluatedPolicyVersion: string | null;
}

export type MetricSignal = "INFORMATIVE" | "NEUTRAL" | "INVERSE" | "INSUFFICIENT";

export interface MetricCalibration {
  id: MetricId;
  weight: number;
  n: number;
  auc: number | null;
  signal: MetricSignal;
  winnersMean: number | null;
  losersMean: number | null;
}

export interface ForecastError { n: number; bias: number | null; mae: number | null }

export interface PolicyChange { path: string; from: number | string; to: number | string; reason: string }

export interface BacktestStats {
  /** AUC of the total score, winners vs losers. */
  scoreAuc: number | null;
  passed: number;
  /** Winners among the PASS verdicts. */
  passPrecision: number | null;
  /** Share of winners that get a PASS. */
  winnersCaught: number | null;
  /** Losers that would still get a PASS. */
  losersPassed: number;
  /** Losers that would be rejected. */
  losersRejected: number;
}

export interface CalibrationProposal {
  version: string;
  policy: GatekeeperPolicy;
  changes: PolicyChange[];
  backtest: {
    /** In-sample: the same launches that produced the proposal. */
    inSample: true;
    base: BacktestStats;
    proposed: BacktestStats;
    verdictChanges: Array<{ id: string; name: string; outcome: OutcomeClass; from: Verdict; to: Verdict; fromScore: number; toScore: number }>;
    /**
     * Out-of-sample (k-fold): every mature launch scored by a policy calibrated WITHOUT it, against the current
     * policy on the same launches. Absent in calibrations older than evolvix-calibration-2026.12.1.
     */
    outOfSample?: OutOfSampleCheck;
  };
}

export interface OutOfSampleCheck {
  folds: number;
  /** Folds whose training launches were enough to propose a change (the rest keep the current policy). */
  foldsWithProposal: number;
  /** Mature launches scored out of sample. */
  launches: number;
  base: BacktestStats;
  proposed: BacktestStats;
  /** The fold proposals agree enough to trust the full one (foldsWithProposal ≥ minFoldsWithProposal). */
  stable: boolean;
}

export interface CalibrationResult {
  policyVersion: string;
  basePolicyVersion: string;
  evaluatedAt: string;
  inputHash: string;
  sample: {
    submitted: number;
    mature: number;
    immature: number;
    invalid: Array<{ id: string; message: string }>;
    classes: Record<OutcomeClass, number>;
    sufficient: boolean;
    lambda: number;
    reason: string | null;
  };
  launches: LaunchAnalysis[];
  verdictMatrix: Record<Verdict, Record<OutcomeClass, number>>;
  scoreAuc: number | null;
  metrics: MetricCalibration[];
  forecast: {
    netMargin: ForecastError;
    roi: ForecastError;
    /** Relative: actual price / predicted price − 1. */
    price: ForecastError;
    acos: ForecastError;
    returnRate: ForecastError;
    /** Relative: actual landed cost / predicted − 1. */
    landed: ForecastError;
    /** Median of our monthly units / the top-10 seller average the decision used. */
    demandCapture: number | null;
  };
  recommendations: string[];
  proposal: CalibrationProposal | null;
  proposalReason: string;
}

// ─── Statistics ───────────────────────────────────────────────────────────────
/** AUC by Mann-Whitney: P(winner > loser), ties ½. null without both classes. */
export function auc(winners: readonly number[], losers: readonly number[]): number | null {
  if (!winners.length || !losers.length) return null;
  let wins = 0;
  for (const w of winners) for (const l of losers) wins += w > l ? 1 : w === l ? 0.5 : 0;
  return wins / (winners.length * losers.length);
}

function forecastError(pairs: Array<[actual: number, predicted: number]>, relative = false): ForecastError {
  if (!pairs.length) return { n: 0, bias: null, mae: null };
  const errs = pairs.map(([a, p]) => (relative ? (p === 0 ? 0 : a / p - 1) : a - p));
  return { n: pairs.length, bias: round4(mean(errs)), mae: round4(mean(errs.map(Math.abs))) };
}

const pct = (x: number, digits = 1) => `${(x * 100).toFixed(digits)} %`;
const pp = (x: number) => `${(x * 100).toFixed(1)} pp`;
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const shiftCurve = (c: Curve, dx: number): Curve => c.map(([x, y]) => [round4(x + dx), y] as const) as unknown as Curve;

/** Outcome class of a mature launch, with the reasons (policy thresholds). */
export function classifyOutcome(o: LaunchOutcome, policy: CalibrationPolicy = CALIBRATION_POLICY): { outcome: OutcomeClass; reasons: string[]; monthlyUnits: number; marginAfterAds: number } {
  const monthlyUnits = (o.unitsSold / o.observedDays) * policy.daysPerMonth;
  const marginAfterAds = o.netMargin - o.tacos;
  const w = policy.outcome.winner;
  const l = policy.outcome.loser;
  const loser: string[] = [];
  if (o.discontinued) loser.push("producto discontinuado");
  if (monthlyUnits <= l.maxMonthlyUnits) loser.push(`${Math.round(monthlyUnits)} uds/mes ≤ ${l.maxMonthlyUnits}`);
  if (marginAfterAds <= l.maxMarginAfterAds) loser.push(`margen tras publicidad ${pct(marginAfterAds)} ≤ ${pct(l.maxMarginAfterAds, 0)}`);
  if (loser.length) return { outcome: "LOSER", reasons: loser, monthlyUnits, marginAfterAds };
  const miss: string[] = [];
  if (monthlyUnits < w.minMonthlyUnits) miss.push(`${Math.round(monthlyUnits)} uds/mes < ${w.minMonthlyUnits}`);
  if (marginAfterAds < w.minMarginAfterAds) miss.push(`margen tras publicidad ${pct(marginAfterAds)} < ${pct(w.minMarginAfterAds, 0)}`);
  if (o.rating !== undefined && o.rating < w.minRating) miss.push(`valoración ${o.rating} < ${w.minRating}`);
  if (miss.length) return { outcome: "MARGINAL", reasons: miss, monthlyUnits, marginAfterAds };
  return { outcome: "WINNER", reasons: [`${Math.round(monthlyUnits)} uds/mes y margen tras publicidad ${pct(marginAfterAds)}`], monthlyUnits, marginAfterAds };
}

/** Rescale weights so they sum to exactly 100 in multiples of `step` (largest remainder). */
export function normaliseWeights(raw: Record<MetricId, number>, step: number, minWeight: number): Record<MetricId, number> {
  const ids = Object.keys(raw) as MetricId[];
  const floored = Object.fromEntries(ids.map((id) => [id, Math.max(minWeight, raw[id])])) as Record<MetricId, number>;
  const total = ids.reduce((s, id) => s + floored[id], 0);
  const units = Math.round(100 / step);
  const exact = ids.map((id) => ({ id, u: (floored[id] / total) * units }));
  const base = exact.map((e) => ({ id: e.id, u: Math.floor(e.u), rem: e.u - Math.floor(e.u) }));
  let left = units - base.reduce((s, b) => s + b.u, 0);
  // largest remainder; ties broken by metric id so the result is deterministic
  for (const b of [...base].sort((a, c) => c.rem - a.rem || a.id.localeCompare(c.id))) {
    if (left <= 0) break;
    b.u += 1;
    left -= 1;
  }
  return Object.fromEntries(base.map((b) => [b.id, b.u * step])) as Record<MetricId, number>;
}

function backtestStats(rows: Array<{ outcome: OutcomeClass; score: number; verdict: Verdict }>): BacktestStats {
  const winners = rows.filter((r) => r.outcome === "WINNER");
  const losers = rows.filter((r) => r.outcome === "LOSER");
  const passed = rows.filter((r) => r.verdict === "PASS");
  const a = auc(winners.map((r) => r.score), losers.map((r) => r.score));
  return {
    scoreAuc: a === null ? null : round4(a),
    passed: passed.length,
    passPrecision: passed.length ? round4(passed.filter((r) => r.outcome === "WINNER").length / passed.length) : null,
    winnersCaught: winners.length ? round4(winners.filter((r) => r.verdict === "PASS").length / winners.length) : null,
    losersPassed: losers.filter((r) => r.verdict === "PASS").length,
    losersRejected: losers.filter((r) => r.verdict === "REJECT").length,
  };
}

// ─── Engine ───────────────────────────────────────────────────────────────────
export function calibratePolicy(records: readonly LaunchRecord[], options: CalibrationOptions): CalibrationResult {
  const base = options.basePolicy ?? DEFAULT_POLICY;
  const cp = options.policy ?? CALIBRATION_POLICY;
  assertValidPolicy(base);
  const evaluatedAt = new Date(options.evaluatedAt).toISOString();
  const invalid: CalibrationResult["sample"]["invalid"] = [];

  type Row = { rec: LaunchRecord; input: CandidateInput; result: GatekeeperResult; a: LaunchAnalysis };
  const rows: Row[] = [];
  const seen = new Set<string>();
  for (const rec of [...records].sort((x, y) => x.id.localeCompare(y.id))) {
    if (seen.has(rec.id)) { invalid.push({ id: rec.id, message: "Lanzamiento duplicado (mismo id): solo cuenta el primero." }); continue; }
    seen.add(rec.id);
    const parsedOutcome = launchOutcomeSchema.safeParse(rec.outcome);
    if (!parsedOutcome.success) {
      invalid.push({ id: rec.id, message: `Resultado inválido: ${parsedOutcome.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}` });
      continue;
    }
    const o = parsedOutcome.data;
    let input: CandidateInput;
    try {
      input = parseCandidate(rec.input);
    } catch (e) {
      invalid.push({ id: rec.id, message: e instanceof GatekeeperInputError ? e.message : String(e) });
      continue;
    }
    const result = evaluateCandidate(input, { evaluatedAt, policy: base });
    const ue = result.unitEconomics[o.marketplace];
    if (!ue) { invalid.push({ id: rec.id, message: `El candidato no tiene economía para ${o.marketplace}.` }); continue; }
    const mature = o.observedDays >= cp.minObservedDays;
    const cls = classifyOutcome(o, cp);
    const m09 = result.metrics.find((m) => m.id === "M09_ACQUISITION_COST");
    const expectedAcos = typeof m09?.observed.expectedAcos === "number" ? m09.observed.expectedAcos : null;
    const marketInput = input.markets.find((m) => m.marketplace === o.marketplace)!;
    rows.push({
      rec, input, result,
      a: {
        id: rec.id,
        name: rec.name ?? input.product.name,
        marketplace: o.marketplace,
        mature,
        outcome: mature ? cls.outcome : null,
        outcomeReasons: mature ? cls.reasons : [`${o.observedDays} días observados < ${cp.minObservedDays}: aún no cuenta`],
        actual: {
          monthlyUnits: round2(cls.monthlyUnits), marginAfterAds: round4(cls.marginAfterAds), netMargin: o.netMargin,
          roi: o.roi ?? null, acos: o.acos ?? null, price: o.avgSellingPrice, rating: o.rating ?? null,
        },
        predicted: {
          score: result.totalScore, verdict: result.verdict, netMargin: round4(ue.netMargin), roi: round4(ue.roi), price: ue.grossPrice,
          expectedAcos: expectedAcos === null ? null : round4(expectedAcos), topSellerMonthlyUnits: input.signals.monthlyUnits,
          returnRate: marketInput.returnRate, landedCost: round2(ue.landed.total),
        },
        errors: { netMargin: round4(o.netMargin - ue.netMargin), roi: o.roi === undefined ? null : round4(o.roi - ue.roi) },
        evaluatedPolicyVersion: rec.evaluatedPolicyVersion ?? null,
      },
    });
  }

  const mature = rows.filter((r) => r.a.mature);
  const classes: Record<OutcomeClass, number> = { WINNER: 0, MARGINAL: 0, LOSER: 0 };
  for (const r of mature) classes[r.a.outcome!] += 1;
  const n = mature.length;
  const lambda = n / (n + cp.priorLaunches);
  let reason: string | null = null;
  if (n < cp.sample.minLaunches) reason = `Hay ${n} lanzamiento(s) maduro(s) (≥ ${cp.minObservedDays} días); hacen falta ${cp.sample.minLaunches} para proponer cambios.`;
  else if (classes.WINNER < cp.sample.minPerClass || classes.LOSER < cp.sample.minPerClass) reason = `Hacen falta al menos ${cp.sample.minPerClass} ganadores y ${cp.sample.minPerClass} perdedores (hay ${classes.WINNER} y ${classes.LOSER}).`;
  const sufficient = reason === null;

  // verdict × outcome
  const verdictMatrix: CalibrationResult["verdictMatrix"] = {
    PASS: { WINNER: 0, MARGINAL: 0, LOSER: 0 }, REVIEW: { WINNER: 0, MARGINAL: 0, LOSER: 0 }, REJECT: { WINNER: 0, MARGINAL: 0, LOSER: 0 },
  };
  for (const r of mature) verdictMatrix[r.result.verdict][r.a.outcome!] += 1;
  const winners = mature.filter((r) => r.a.outcome === "WINNER");
  const losers = mature.filter((r) => r.a.outcome === "LOSER");
  const scoreAucRaw = auc(winners.map((r) => r.result.totalScore), losers.map((r) => r.result.totalScore));

  // per-metric discrimination
  const metrics: MetricCalibration[] = (Object.keys(base.weights) as MetricId[]).map((id) => {
    const score = (r: Row) => r.result.metrics.find((m) => m.id === id)!;
    const w = winners.filter((r) => score(r).dataComplete).map((r) => score(r).score);
    const l = losers.filter((r) => score(r).dataComplete).map((r) => score(r).score);
    const enough = w.length >= cp.sample.minPerClass && l.length >= cp.sample.minPerClass;
    const a = enough ? auc(w, l) : null;
    const gap = enough ? Math.abs(mean(w) - mean(l)) : 0;
    const signal: MetricSignal = a === null ? "INSUFFICIENT"
      : gap < cp.discrimination.minMeanGap ? "NEUTRAL"
      : a >= cp.discrimination.informative ? "INFORMATIVE" : a <= cp.discrimination.inverse ? "INVERSE" : "NEUTRAL";
    return {
      id, weight: base.weights[id], n: w.length + l.length, auc: a === null ? null : round4(a), signal,
      winnersMean: w.length ? round4(mean(w)) : null, losersMean: l.length ? round4(mean(l)) : null,
    };
  });

  // forecast errors
  const forecast: CalibrationResult["forecast"] = {
    netMargin: forecastError(mature.map((r) => [r.a.actual.netMargin, r.a.predicted.netMargin])),
    roi: forecastError(mature.filter((r) => r.a.actual.roi !== null).map((r) => [r.a.actual.roi!, r.a.predicted.roi])),
    price: forecastError(mature.map((r) => [r.a.actual.price, r.a.predicted.price]), true),
    acos: forecastError(mature.filter((r) => r.a.actual.acos !== null && r.a.predicted.expectedAcos !== null).map((r) => [r.a.actual.acos!, r.a.predicted.expectedAcos!])),
    returnRate: forecastError(mature.filter((r) => r.rec.outcome.returnRate !== undefined).map((r) => [r.rec.outcome.returnRate!, r.a.predicted.returnRate])),
    landed: forecastError(mature.filter((r) => r.rec.outcome.landedCostPerUnit !== undefined).map((r) => [r.rec.outcome.landedCostPerUnit!, r.a.predicted.landedCost]), true),
    demandCapture: (() => {
      const xs = mature.filter((r) => r.a.predicted.topSellerMonthlyUnits > 0).map((r) => r.a.actual.monthlyUnits / r.a.predicted.topSellerMonthlyUnits);
      return xs.length ? round4(median(xs)) : null;
    })(),
  };

  // input-side recommendations (they correct the inputs, not the policy)
  const rc = cp.recommendations;
  const recommendations: string[] = [];
  if (forecast.price.bias !== null && forecast.price.bias <= -rc.priceGap) recommendations.push(`El precio real quedó un ${pct(-forecast.price.bias)} por debajo del previsto de media: evalúa los candidatos al precio que sostiene la competencia, no al de salida.`);
  if (forecast.returnRate.bias !== null && forecast.returnRate.bias >= rc.returnRateGap) recommendations.push(`Las devoluciones reales superan las previstas en ${pp(forecast.returnRate.bias)} de media: sube la tasa de devolución de los candidatos de esas categorías.`);
  if (forecast.landed.bias !== null && forecast.landed.bias >= rc.landedGap) recommendations.push(`El coste aterrizado real fue un ${pct(forecast.landed.bias)} superior al previsto: revisa flete, aranceles y gastos en origen de las cotizaciones.`);
  if (forecast.acos.bias !== null && forecast.acos.bias >= rc.acosGap) recommendations.push(`El ACOS real superó al esperado en ${pp(forecast.acos.bias)}: la conversión PPC o el CPC de Helium 10 son optimistas; usa una conversión más prudente.`);
  if (forecast.netMargin.bias !== null && forecast.netMargin.bias > cp.knockouts.marginBiasTolerance) recommendations.push(`El margen real supera al previsto en ${pp(forecast.netMargin.bias)}: la previsión es prudente. La calibración nunca relaja un knockout sola; si quieres relajarlo, es una decisión aparte.`);

  const inputHash = sha256({
    records: rows.map((r) => ({ id: r.rec.id, input: r.input, outcome: r.rec.outcome })),
    basePolicy: base, calibrationPolicy: cp,
  });
  const result: CalibrationResult = {
    policyVersion: cp.version, basePolicyVersion: base.version, evaluatedAt, inputHash,
    sample: { submitted: records.length, mature: n, immature: rows.length - n, invalid, classes, sufficient, lambda: round4(lambda), reason },
    launches: rows.map((r) => r.a),
    verdictMatrix,
    scoreAuc: scoreAucRaw === null ? null : round4(scoreAucRaw),
    metrics, forecast, recommendations,
    proposal: null,
    proposalReason: reason ?? "",
  };
  if (!sufficient) return result;

  // ─── Proposal ───────────────────────────────────────────────────────────────
  const next: GatekeeperPolicy = structuredClone(base);
  const changes: PolicyChange[] = [];

  // 1 · weights from discrimination
  const wp = cp.weights;
  const raw = { ...base.weights };
  const signalOf = new Map(metrics.map((m) => [m.id, m]));
  for (const m of metrics) {
    if (m.auc === null || m.signal === "NEUTRAL" || Math.abs(m.auc - 0.5) < wp.neutralBand) continue;
    const factor = clamp(1 + wp.sensitivity * lambda * 2 * (m.auc - 0.5), 1 - wp.maxRelativeChange, 1 + wp.maxRelativeChange);
    raw[m.id] = base.weights[m.id] * factor;
  }
  const weights = normaliseWeights(raw, wp.step, wp.minWeight);
  for (const id of Object.keys(weights) as MetricId[]) {
    if (weights[id] === base.weights[id]) continue;
    const m = signalOf.get(id)!;
    const moved = raw[id] !== base.weights[id];
    const up = weights[id] > base.weights[id];
    const reason = !moved
      ? `${m.auc === null ? "Sin datos suficientes para medirla" : `No separa ganadores de perdedores (AUC ${m.auc.toFixed(2)}, medias ${m.winnersMean?.toFixed(2)} frente a ${m.losersMean?.toFixed(2)})`}: ${up ? "sube" : "baja"} solo al reajustar para que los pesos sumen 100.`
      : m.auc! >= 0.5
        ? `Separa ganadores de perdedores (AUC ${m.auc!.toFixed(2)}, n = ${m.n}): gana peso.`
        : `Puntúa más a los perdedores que a los ganadores (AUC ${m.auc!.toFixed(2)}, n = ${m.n}): pierde peso.`;
    next.weights[id] = weights[id];
    changes.push({ path: `weights.${id}`, from: base.weights[id], to: weights[id], reason });
  }

  // 2 · knockouts from optimistic forecasts (tighten only, and never above a proven winner's prediction)
  const k = cp.knockouts;
  const primaryUe = (r: Row) => r.result.unitEconomics[r.input.primaryMarketplace]!;
  const tighten = (opts: {
    bias: number | null; n: number; tolerance: number; max: number; step: number; current: number;
    winnerFloor: number | null; label: string; fmt: (x: number) => string;
  }): { shift: number; note: string } | null => {
    if (opts.bias === null || opts.bias >= -opts.tolerance) return null;
    let shift = Math.floor((clamp(lambda * -opts.bias, 0, opts.max) + 1e-9) / opts.step) * opts.step;
    let note = "";
    if (k.protectWinners && opts.winnerFloor !== null) {
      const safe = Math.max(0, Math.floor((opts.winnerFloor - opts.current - 1e-9) / opts.step) * opts.step);
      if (safe < shift) {
        shift = safe;
        note = ` Limitado para no rechazar a ningún ganador real (el más justo tenía ${opts.label} previsto de ${opts.fmt(opts.winnerFloor)}).`;
      }
    }
    return shift > 0 ? { shift: round4(shift), note } : null;
  };
  const winnerMargins = winners.map((r) => primaryUe(r).netMargin);
  const winnerRois = winners.map((r) => primaryUe(r).roi);
  const mShift = tighten({
    bias: forecast.netMargin.bias, n: forecast.netMargin.n, tolerance: k.marginBiasTolerance, max: k.maxMarginShift, step: k.marginStep,
    current: base.unitEconomics.minNetMargin, winnerFloor: winnerMargins.length ? Math.min(...winnerMargins) : null, label: "un margen", fmt: (x) => pct(x),
  });
  if (mShift) {
    const to = round4(base.unitEconomics.minNetMargin + mShift.shift);
    next.unitEconomics.minNetMargin = to;
    next.unitEconomics.netMargin = shiftCurve(base.unitEconomics.netMargin, mShift.shift);
    changes.push({ path: "unitEconomics.minNetMargin", from: base.unitEconomics.minNetMargin, to, reason: `El margen real quedó ${pp(-forecast.netMargin.bias!)} por debajo del previsto (n = ${forecast.netMargin.n}): el knockout sube ${pp(mShift.shift)} (λ = ${lambda.toFixed(2)}) y la curva de margen se desplaza lo mismo.${mShift.note}` });
  }
  const rShift = tighten({
    bias: forecast.roi.bias, n: forecast.roi.n, tolerance: k.roiBiasTolerance, max: k.maxRoiShift, step: k.roiStep,
    current: base.unitEconomics.minRoi, winnerFloor: winnerRois.length ? Math.min(...winnerRois) : null, label: "un ROI", fmt: (x) => pct(x, 0),
  });
  if (rShift) {
    const to = round4(base.unitEconomics.minRoi + rShift.shift);
    next.unitEconomics.minRoi = to;
    next.unitEconomics.roi = shiftCurve(base.unitEconomics.roi, rShift.shift);
    changes.push({ path: "unitEconomics.minRoi", from: base.unitEconomics.minRoi, to, reason: `El ROI real quedó ${pp(-forecast.roi.bias!)} por debajo del previsto (n = ${forecast.roi.n}): el knockout sube ${pp(rShift.shift)} (λ = ${lambda.toFixed(2)}) y la curva de ROI se desplaza lo mismo.${rShift.note}` });
  }

  // 3 · pass threshold by Youden's J (winners vs the rest), shrunk towards the current value
  const v = cp.verdict;
  let best = { t: base.verdict.passMinScore, j: -Infinity };
  const pos = mature.filter((r) => r.a.outcome === "WINNER").length;
  const neg = n - pos;
  for (let t = v.searchMin; t <= v.searchMax; t += 1) {
    const tp = mature.filter((r) => r.a.outcome === "WINNER" && r.result.totalScore >= t).length;
    const fp = mature.filter((r) => r.a.outcome !== "WINNER" && r.result.totalScore >= t).length;
    const j = tp / pos - (neg ? fp / neg : 0);
    const closer = Math.abs(t - base.verdict.passMinScore) < Math.abs(best.t - base.verdict.passMinScore);
    if (j > best.j + 1e-12 || (Math.abs(j - best.j) <= 1e-12 && closer)) best = { t, j };
  }
  const passShift = clamp(Math.round(lambda * (best.t - base.verdict.passMinScore)), -v.maxShift, v.maxShift);
  const newPass = Math.max(base.verdict.passMinScore + passShift, base.verdict.reviewMinScore + v.minGapToReview);
  if (newPass !== base.verdict.passMinScore) {
    next.verdict.passMinScore = newPass;
    changes.push({ path: "verdict.passMinScore", from: base.verdict.passMinScore, to: newPass, reason: `El umbral que mejor separa a los ganadores en los lanzamientos es ${best.t} (J de Youden ${best.j.toFixed(2)}); se mueve ${newPass - base.verdict.passMinScore > 0 ? "+" : ""}${newPass - base.verdict.passMinScore} con λ = ${lambda.toFixed(2)} y tope ±${v.maxShift}.` });
  }

  if (!changes.length) {
    result.proposalReason = "Los resultados reales son coherentes con la política actual: no hay cambios que proponer.";
    return result;
  }
  // one suffix only: recalibrating a calibrated policy names it after the code's root version again
  next.version = `${base.version.replace(/-cal\.[0-9a-f]{8}$/, "")}-cal.${sha256({ base: base.version, changes }).slice(0, 8)}`;
  assertValidPolicy(next);

  // ─── In-sample backtest ─────────────────────────────────────────────────────
  const rescored = mature.map((r) => ({ r, after: evaluateCandidate(r.input, { evaluatedAt, policy: next }) }));
  const baseStats = backtestStats(mature.map((r) => ({ outcome: r.a.outcome!, score: r.result.totalScore, verdict: r.result.verdict })));
  const proposedStats = backtestStats(rescored.map(({ r, after }) => ({ outcome: r.a.outcome!, score: after.totalScore, verdict: after.verdict })));
  const verdictChanges = rescored
    .filter(({ r, after }) => after.verdict !== r.result.verdict)
    .map(({ r, after }) => ({ id: r.a.id, name: r.a.name, outcome: r.a.outcome!, from: r.result.verdict, to: after.verdict, fromScore: r.result.totalScore, toScore: after.totalScore }));

  const outOfSample = options.crossValidate === false ? undefined : crossValidate(records, mature, options, cp, base, evaluatedAt);
  result.proposal = { version: next.version, policy: next, changes, backtest: { inSample: true, base: baseStats, proposed: proposedStats, verdictChanges, ...(outOfSample ? { outOfSample } : {}) } };
  result.proposalReason = `${changes.length} cambio(s) propuesto(s) con ${n} lanzamientos maduros (λ = ${lambda.toFixed(2)}). Decide el CEO.`;
  return result;
}

/**
 * k-fold cross-validation, deterministic: mature launches sorted by id, launch i goes to fold i mod k. Each fold is
 * calibrated on every other record (immature ones included: they only count in the report) and the policy it
 * proposes (or the current one, if its training set cannot propose) scores the fold's launches.
 */
function crossValidate(
  records: readonly LaunchRecord[], mature: ReadonlyArray<{ rec: LaunchRecord; input: CandidateInput; result: GatekeeperResult; a: LaunchAnalysis }>,
  options: CalibrationOptions, cp: CalibrationPolicy, base: GatekeeperPolicy, evaluatedAt: string,
): OutOfSampleCheck {
  const k = Math.max(2, Math.min(cp.crossValidation.folds, mature.length));
  const sorted = [...mature].sort((x, y) => x.rec.id.localeCompare(y.rec.id));
  const baseRows: Array<{ outcome: OutcomeClass; score: number; verdict: Verdict }> = [];
  const heldRows: typeof baseRows = [];
  let foldsWithProposal = 0;
  for (let f = 0; f < k; f++) {
    const fold = sorted.filter((_, i) => i % k === f);
    const out = new Set(fold.map((r) => r.rec.id));
    const train = calibratePolicy(records.filter((r) => !out.has(r.id)), { ...options, crossValidate: false });
    const policy = train.proposal?.policy ?? base;
    if (train.proposal) foldsWithProposal++;
    for (const r of fold) {
      const held = policy === base ? r.result : evaluateCandidate(r.input, { evaluatedAt, policy });
      baseRows.push({ outcome: r.a.outcome!, score: r.result.totalScore, verdict: r.result.verdict });
      heldRows.push({ outcome: r.a.outcome!, score: held.totalScore, verdict: held.verdict });
    }
  }
  return {
    folds: k, foldsWithProposal, launches: sorted.length, base: backtestStats(baseRows), proposed: backtestStats(heldRows),
    stable: foldsWithProposal >= cp.crossValidation.minFoldsWithProposal,
  };
}

/** Re-score candidates with two policies and list the verdicts that would change (shadow run over the pipeline). */
export function shadowEvaluate(
  candidates: ReadonlyArray<{ id: string; name: string; input: CandidateInput }>,
  current: GatekeeperPolicy,
  proposed: GatekeeperPolicy,
  evaluatedAt: Date | string,
): { total: number; changed: Array<{ id: string; name: string; from: Verdict; to: Verdict; fromScore: number; toScore: number }>; failed: Array<{ id: string; message: string }> } {
  const changed: Array<{ id: string; name: string; from: Verdict; to: Verdict; fromScore: number; toScore: number }> = [];
  const failed: Array<{ id: string; message: string }> = [];
  for (const c of candidates) {
    try {
      const a = evaluateCandidate(c.input, { evaluatedAt, policy: current });
      const b = evaluateCandidate(c.input, { evaluatedAt, policy: proposed });
      if (a.verdict !== b.verdict || a.totalScore !== b.totalScore) changed.push({ id: c.id, name: c.name, from: a.verdict, to: b.verdict, fromScore: a.totalScore, toScore: b.totalScore });
    } catch (e) {
      failed.push({ id: c.id, message: e instanceof Error ? e.message : String(e) });
    }
  }
  const order: Record<Verdict, number> = { PASS: 0, REVIEW: 1, REJECT: 2 };
  changed.sort((x, y) => Number(x.from === x.to) - Number(y.from === y.to) || order[x.to] - order[y.to] || x.name.localeCompare(y.name));
  return { total: candidates.length, changed, failed };
}
