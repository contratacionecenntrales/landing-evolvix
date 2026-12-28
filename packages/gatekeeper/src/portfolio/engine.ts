import { evaluateCandidate, GatekeeperInputError, parseCandidate } from "../engine.js";
import { computeUnitEconomics } from "../finance/unit-economics.js";
import { MARKETPLACE_PROFILES } from "../finance/fee-schedules/marketplaces.js";
import { sha256 } from "../math/hash.js";
import { round2, round4 } from "../math/stats.js";
import { DEFAULT_POLICY, type GatekeeperPolicy } from "../policy.js";
import type { CandidateInput, Currency, GatekeeperResult, MarketplaceId, MetricId, Verdict } from "../types.js";
import { assertValidPortfolioPolicy, PORTFOLIO_POLICY, ROUND_LABEL, type PortfolioPolicy, type RoundId, type ScenarioId, type ScenarioSpec } from "./policy.js";

/**
 * Bulk analysis in rounds: many candidates → the real 12-Point Gatekeeper on each, plus a fixed set of
 * adverse scenarios and the breaking points of the primary marketplace → a funnel of rounds → one ranking.
 * Pure and deterministic: same candidates, policies and `evaluatedAt` → byte-identical result.
 * It informs; it creates no evaluation and moves no product (the CEO decides).
 */
export interface PortfolioOptions {
  evaluatedAt: Date | string;
  policy?: GatekeeperPolicy;
  portfolioPolicy?: PortfolioPolicy;
}

export interface ScenarioOutcome {
  id: ScenarioId;
  label: string;
  totalScore: number;
  verdict: Verdict;
  netMargin: number;
  roi: number;
  /** Primary marketplace keeps margin and ROI above the knockout floors. */
  passesEconomics: boolean;
  knockouts: string[];
}

export interface BreakingPoints {
  /** Largest price cut (fraction) before margin or ROI hit the knockout floor; 0 if it already fails. */
  maxPriceDrop: number;
  /** True when the search range ran out before breaking (the real cushion is at least this). */
  maxPriceDropCapped: boolean;
  /** Largest supplier-cost increase (fraction) before a knockout. */
  maxCostIncrease: number;
  maxCostIncreaseCapped: boolean;
  /** When the base fails: price rise (fraction) needed to clear the floors, or null if not within range. */
  priceRiseNeeded: number | null;
  /** Primary price at which margin and ROI clear the floors exactly. */
  minViablePrice: number | null;
}

export interface RoundOutcome { id: RoundId; passed: boolean; reason: string }

export interface PortfolioEntry {
  index: number;
  candidateId: string;
  name: string;
  category: string;
  primaryMarketplace: MarketplaceId;
  currency: Currency;
  inputHash: string;
  base: {
    totalScore: number;
    verdict: Verdict;
    knockouts: string[];
    netMargin: number;
    roi: number;
    netProfit: number;
    breakEvenAcos: number;
    sellingPrice: number;
    landedCost: number;
    viableMarkets: number;
    markets: number;
    dataComplete: boolean;
  };
  metricScores: Record<MetricId, number>;
  weakestMetric: MetricId;
  scenarios: ScenarioOutcome[];
  robustness: number;
  breakingPoints: BreakingPoints;
  rounds: RoundOutcome[];
  survivedRounds: number;
  eliminatedIn: RoundId | null;
  finalist: boolean;
  duplicateOf: string | null;
  components: { score: number; robustness: number; priceCushion: number; crossMarket: number };
  portfolioScore: number;
  rank: number;
}

export interface InvalidCandidate { index: number; candidateId: string | null; issues: Array<{ path: string; message: string }> }

export interface PortfolioResult {
  policyVersion: string;
  gatekeeperPolicyVersion: string;
  evaluatedAt: string;
  inputHash: string;
  entries: PortfolioEntry[];
  invalid: InvalidCandidate[];
  funnel: Array<{ round: RoundId; label: string; entered: number; passed: number }>;
  stats: {
    submitted: number;
    valid: number;
    finalists: number;
    verdicts: Record<Verdict, number>;
    knockouts: Array<{ code: string; count: number }>;
    scenarioBreaks: Array<{ id: ScenarioId; label: string; count: number }>;
    metrics: Array<{ id: MetricId; mean: number; weakestCount: number }>;
    /** Median robustness of the candidates that clear round 1 (knocked-out ones are 0 by construction). */
    medianRobustness: number | null;
  };
}

const ROUNDS: RoundId[] = ["HARD_FILTER", "QUALITY", "STRESS", "CUSHION"];

export function applyScenario(c: CandidateInput, s: ScenarioSpec): CandidateInput {
  const v = structuredClone(c);
  v.markets = v.markets.map((m) => {
    const region = MARKETPLACE_PROFILES[m.marketplace].region;
    return {
      ...m,
      sellingPrice: m.sellingPrice * (s.priceFactor ?? 1),
      returnRate: Math.min(1, m.returnRate * (s.returnRateFactor ?? 1)),
      additionalTariffRate: s.tariffAdd && s.tariffAdd.regions.includes(region) ? m.additionalTariffRate + s.tariffAdd.rate : m.additionalTariffRate,
    };
  });
  v.sourcing = { ...v.sourcing, unitCost: v.sourcing.unitCost * (s.unitCostFactor ?? 1) };
  if (v.sourcing.freight && (s.freightFactor || s.freightFixedFactor)) {
    const f = v.sourcing.freight;
    v.sourcing.freight = {
      ...f,
      ...(f.ratePerCbm !== undefined ? { ratePerCbm: f.ratePerCbm * (s.freightFactor ?? 1) } : {}),
      ...(f.ratePerKg !== undefined ? { ratePerKg: f.ratePerKg * (s.freightFactor ?? 1) } : {}),
      fixedCostPerShipment: f.fixedCostPerShipment * (s.freightFixedFactor ?? 1),
    };
  }
  if (s.usdStrength) v.fx = { ...v.fx, EUR: v.fx.EUR * s.usdStrength, GBP: v.fx.GBP * s.usdStrength };
  return v;
}

/** Margin and ROI of the primary marketplace above the knockout floors, after scaling price and unit cost. */
function primaryPasses(c: CandidateInput, priceFactor: number, costFactor: number, gk: GatekeeperPolicy): boolean {
  const m = c.markets.find((x) => x.marketplace === c.primaryMarketplace)!;
  const ue = computeUnitEconomics(c.product, { ...c.sourcing, unitCost: c.sourcing.unitCost * costFactor }, { ...m, sellingPrice: m.sellingPrice * priceFactor }, c.fx);
  return ue.netMargin >= gk.unitEconomics.minNetMargin && ue.roi >= gk.unitEconomics.minRoi;
}

/**
 * Bisection on a monotone predicate (profit rises with price and falls with cost — checked by the
 * director's stress sweep). Returns the largest x in [0, max] with ok(x), and whether max itself was ok.
 */
function largestOk(ok: (x: number) => boolean, max: number, iterations: number): { value: number; capped: boolean } {
  if (!ok(0)) return { value: 0, capped: false };
  if (ok(max)) return { value: max, capped: true };
  let lo = 0, hi = max;
  for (let i = 0; i < iterations; i++) {
    const mid = (lo + hi) / 2;
    if (ok(mid)) lo = mid; else hi = mid;
  }
  return { value: lo, capped: false };
}

export function breakingPoints(c: CandidateInput, gk: GatekeeperPolicy = DEFAULT_POLICY, pp: PortfolioPolicy = PORTFOLIO_POLICY): BreakingPoints {
  const b = pp.breakingPoint;
  const price = c.markets.find((x) => x.marketplace === c.primaryMarketplace)!.sellingPrice;
  const drop = largestOk((d) => primaryPasses(c, 1 - d, 1, gk), b.maxPriceDrop, b.iterations);
  const cost = largestOk((u) => primaryPasses(c, 1, 1 + u, gk), b.maxCostIncrease, b.iterations);
  let priceRiseNeeded: number | null = null;
  let minViablePrice: number | null = null;
  if (primaryPasses(c, 1, 1, gk)) {
    minViablePrice = drop.capped ? null : price * (1 - drop.value);
  } else if (primaryPasses(c, 1 + b.maxPriceRise, 1, gk)) {
    // smallest rise that passes = max − largest "still failing" distance from the top
    let lo = 0, hi = b.maxPriceRise;
    for (let i = 0; i < b.iterations; i++) {
      const mid = (lo + hi) / 2;
      if (primaryPasses(c, 1 + mid, 1, gk)) hi = mid; else lo = mid;
    }
    priceRiseNeeded = hi;
    minViablePrice = price * (1 + hi);
  }
  return {
    maxPriceDrop: round4(drop.value), maxPriceDropCapped: drop.capped,
    maxCostIncrease: round4(cost.value), maxCostIncreaseCapped: cost.capped,
    priceRiseNeeded: priceRiseNeeded === null ? null : round4(priceRiseNeeded),
    minViablePrice: minViablePrice === null ? null : round2(minViablePrice),
  };
}

const econKnockout = (r: GatekeeperResult) => r.knockouts.some((k) => k.metric === "M03_UNIT_ECONOMICS");
const pct = (x: number) => `${(x * 100).toFixed(1).replace(".", ",")} %`;
const finite = (x: number) => (Number.isFinite(x) ? x : x > 0 ? 1e6 : -1e6);

export function evaluatePortfolio(raws: readonly unknown[], options: PortfolioOptions): PortfolioResult {
  const gk = options.policy ?? DEFAULT_POLICY;
  const pp = options.portfolioPolicy ?? PORTFOLIO_POLICY;
  assertValidPortfolioPolicy(pp);
  if (raws.length > pp.maxCandidates) throw new Error(`Demasiados candidatos: ${raws.length} > ${pp.maxCandidates} por análisis (política ${pp.version}).`);
  const evaluatedAt = new Date(options.evaluatedAt).toISOString();

  const invalid: InvalidCandidate[] = [];
  const seen = new Map<string, string>();
  const entries: Array<Omit<PortfolioEntry, "rank">> = [];

  raws.forEach((raw, index) => {
    let c: CandidateInput;
    try {
      c = parseCandidate(raw);
    } catch (e) {
      const id = raw && typeof raw === "object" && typeof (raw as { id?: unknown }).id === "string" ? (raw as { id: string }).id : null;
      invalid.push({ index, candidateId: id, issues: e instanceof GatekeeperInputError ? e.issues : [{ path: "", message: String(e) }] });
      return;
    }
    const base = evaluateCandidate(c, { evaluatedAt, policy: gk });
    const ue = base.unitEconomics[c.primaryMarketplace]!;
    const { id: _id, ...content } = c;
    const contentHash = sha256(content);
    const duplicateOf = seen.get(contentHash) ?? null;
    if (!duplicateOf) seen.set(contentHash, c.id);

    const scenarios: ScenarioOutcome[] = pp.scenarios.map((s) => {
      const r = evaluateCandidate(applyScenario(c, s), { evaluatedAt, policy: gk });
      const sue = r.unitEconomics[c.primaryMarketplace]!;
      return {
        id: s.id, label: s.label, totalScore: r.totalScore, verdict: r.verdict,
        netMargin: round4(finite(sue.netMargin)), roi: round4(finite(sue.roi)), passesEconomics: !econKnockout(r),
        knockouts: [...new Set(r.knockouts.map((k) => k.code))],
      };
    });
    const robustness = round4(scenarios.filter((s) => s.passesEconomics).length / scenarios.length);
    const bp = breakingPoints(c, gk, pp);
    const metricScores = Object.fromEntries(base.metrics.map((m) => [m.id, m.score])) as Record<MetricId, number>;
    // weakest = the metric that loses the most points (weight × (1 − score)), ties by id
    const weakestMetric = [...base.metrics].sort((a, b) => b.weight * (1 - b.score) - a.weight * (1 - a.score) || a.id.localeCompare(b.id))[0]!.id;
    const viableMarkets = Object.values(base.unitEconomics).filter((e) => e.complete && e.netMargin >= gk.crossMarket.minNetMargin && e.roi >= gk.crossMarket.minRoi).length;
    const knockouts = [...new Set(base.knockouts.map((k) => k.code))];

    const r = pp.rounds;
    const rounds: RoundOutcome[] = [];
    const push = (id: RoundId, passed: boolean, okReason: string, failReason: string) => rounds.push({ id, passed, reason: passed ? okReason : failReason });
    push("HARD_FILTER", !duplicateOf && knockouts.length === 0, "Sin knockouts.",
      duplicateOf ? `Duplicado de ${duplicateOf} (mismos datos).` : `Knockouts: ${knockouts.join(", ")}.`);
    push("QUALITY", base.totalScore >= r.minBaseScore, `Puntuación ${base.totalScore} ≥ ${r.minBaseScore}.`, `Puntuación ${base.totalScore} < ${r.minBaseScore}.`);
    const broken = scenarios.filter((s) => !s.passesEconomics).map((s) => s.label);
    push("STRESS", robustness >= r.minRobustness, `Aguanta ${pct(robustness)} de los escenarios.`,
      `Aguanta ${pct(robustness)} de los escenarios (< ${pct(r.minRobustness)}); cae en: ${broken.join(", ")}.`);
    const cushionOk = bp.maxPriceDrop >= r.minPriceDropCushion && bp.maxCostIncrease >= r.minCostIncreaseCushion;
    push("CUSHION", cushionOk, `Absorbe −${pct(bp.maxPriceDrop)} de precio y +${pct(bp.maxCostIncrease)} de fábrica.`,
      `Colchón insuficiente: precio −${pct(bp.maxPriceDrop)} (mín. ${pct(r.minPriceDropCushion)}), fábrica +${pct(bp.maxCostIncrease)} (mín. ${pct(r.minCostIncreaseCushion)}).`);
    const firstFail = rounds.findIndex((x) => !x.passed);
    const survivedRounds = firstFail === -1 ? rounds.length : firstFail;

    const w = pp.ranking.weights;
    const components = {
      score: round4(base.totalScore / 100),
      robustness,
      priceCushion: round4(Math.min(1, bp.maxPriceDrop / pp.ranking.fullPriceCushion)),
      crossMarket: metricScores.M11_CROSS_MARKET,
    };
    const portfolioScore = round4(w.score * components.score + w.robustness * components.robustness + w.priceCushion * components.priceCushion + w.crossMarket * components.crossMarket);

    entries.push({
      index, candidateId: c.id, name: c.product.name, category: c.product.category, primaryMarketplace: c.primaryMarketplace,
      currency: ue.currency, inputHash: base.inputHash,
      base: {
        totalScore: base.totalScore, verdict: base.verdict, knockouts,
        netMargin: round4(finite(ue.netMargin)), roi: round4(finite(ue.roi)), netProfit: round2(ue.netProfit), breakEvenAcos: round4(ue.breakEvenAcos),
        sellingPrice: ue.grossPrice, landedCost: round2(ue.landed.total), viableMarkets, markets: c.markets.length,
        dataComplete: base.metrics.every((m) => m.dataComplete),
      },
      metricScores, weakestMetric, scenarios, robustness, breakingPoints: bp,
      rounds, survivedRounds, eliminatedIn: firstFail === -1 ? null : rounds[firstFail]!.id, finalist: firstFail === -1,
      duplicateOf, components, portfolioScore,
    });
  });

  // Finalists first, then how far each got, then the portfolio score; ties by id (stable, deterministic)
  const ranked: PortfolioEntry[] = [...entries]
    .sort((a, b) => b.survivedRounds - a.survivedRounds || b.portfolioScore - a.portfolioScore || a.candidateId.localeCompare(b.candidateId) || a.index - b.index)
    .map((e, i) => ({ ...e, rank: i + 1 }));

  const funnel = ROUNDS.map((round, i) => ({
    round, label: ROUND_LABEL[round],
    entered: ranked.filter((e) => e.survivedRounds >= i).length,
    passed: ranked.filter((e) => e.survivedRounds >= i + 1).length,
  }));
  const count = <K extends string>(keys: K[]) => {
    const m = new Map<K, number>();
    for (const k of keys) m.set(k, (m.get(k) ?? 0) + 1);
    return m;
  };
  const ko = count(ranked.flatMap((e) => e.base.knockouts));
  const breaks = count(ranked.flatMap((e) => e.scenarios.filter((s) => !s.passesEconomics).map((s) => s.id)));
  const metricIds = Object.keys(gk.weights) as MetricId[];
  const weakest = count(ranked.map((e) => e.weakestMetric));
  const robust = ranked.filter((e) => e.survivedRounds >= 1).map((e) => e.robustness).sort((a, b) => a - b);

  return {
    policyVersion: pp.version,
    gatekeeperPolicyVersion: gk.version,
    evaluatedAt,
    inputHash: sha256({ candidates: ranked.map((e) => e.inputHash).sort(), invalid: invalid.length, policy: pp.version, gatekeeper: gk.version }),
    entries: ranked,
    invalid,
    funnel,
    stats: {
      submitted: raws.length,
      valid: ranked.length,
      finalists: ranked.filter((e) => e.finalist).length,
      verdicts: { PASS: ranked.filter((e) => e.base.verdict === "PASS").length, REVIEW: ranked.filter((e) => e.base.verdict === "REVIEW").length, REJECT: ranked.filter((e) => e.base.verdict === "REJECT").length },
      knockouts: [...ko].map(([code, n]) => ({ code, count: n })).sort((a, b) => b.count - a.count || a.code.localeCompare(b.code)),
      scenarioBreaks: pp.scenarios.map((s) => ({ id: s.id, label: s.label, count: breaks.get(s.id) ?? 0 })).sort((a, b) => b.count - a.count),
      metrics: metricIds.map((id) => ({
        id, mean: ranked.length ? round4(ranked.reduce((s, e) => s + e.metricScores[id], 0) / ranked.length) : 0, weakestCount: weakest.get(id) ?? 0,
      })),
      medianRobustness: robust.length ? robust[Math.floor((robust.length - 1) / 2)]! : null,
    },
  };
}

/** Round-over-round comparison of two runs (same candidate ids): rank moves, verdict changes, entries in/out. */
export interface PortfolioDelta {
  moved: Array<{ candidateId: string; name: string; prevRank: number; rank: number; delta: number; prevVerdict: Verdict; verdict: Verdict; prevFinalist: boolean; finalist: boolean; scoreDelta: number }>;
  added: string[];
  removed: string[];
}

export function comparePortfolios(prev: Pick<PortfolioResult, "entries">, next: Pick<PortfolioResult, "entries">): PortfolioDelta {
  const before = new Map(prev.entries.map((e) => [e.candidateId, e]));
  const after = new Map(next.entries.map((e) => [e.candidateId, e]));
  const moved = next.entries.filter((e) => before.has(e.candidateId)).map((e) => {
    const p = before.get(e.candidateId)!;
    return {
      candidateId: e.candidateId, name: e.name, prevRank: p.rank, rank: e.rank, delta: p.rank - e.rank,
      prevVerdict: p.base.verdict, verdict: e.base.verdict, prevFinalist: p.finalist, finalist: e.finalist,
      scoreDelta: round2(e.base.totalScore - p.base.totalScore),
    };
  });
  return {
    moved,
    added: next.entries.filter((e) => !before.has(e.candidateId)).map((e) => e.candidateId),
    removed: prev.entries.filter((e) => !after.has(e.candidateId)).map((e) => e.candidateId),
  };
}
