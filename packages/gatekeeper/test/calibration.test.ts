import { describe, expect, it } from "vitest";
import {
  assertValidPolicy, auc, MARKETPLACES, calibratePolicy, classifyOutcome, DEFAULT_POLICY, evaluateCandidate, normaliseWeights, shadowEvaluate,
  type CandidateInput, type LaunchRecord, type MetricId,
} from "../src/index.js";
import { AT, candidate } from "./helpers.js";

/** Uncrowded variant (few competitors over 100 reviews) or crowded one (every competitor over 100 reviews). */
function variant(i: number, crowded: boolean): CandidateInput {
  return candidate((c) => {
    c.id = `${crowded ? "crowded" : "open"}-${i}`;
    c.product.name = `${c.product.name} ${crowded ? "C" : "O"}${i}`;
    c.sourcing.unitCost = c.sourcing.unitCost * (1 + i * 0.02);
    c.signals.competitors = c.signals.competitors.map((x) => ({ ...x, reviews: crowded ? 6000 : 40 }));
  });
}
const predicted = (c: CandidateInput) => evaluateCandidate(c, { evaluatedAt: AT }).unitEconomics[c.primaryMarketplace]!;

/** 8 winners in open niches, 6 losers in crowded ones; every forecast optimistic by `erosion`. */
function dataset(erosion = 0.05): LaunchRecord[] {
  const out: LaunchRecord[] = [];
  for (let i = 0; i < 8; i++) {
    const input = variant(i, false);
    const ue = predicted(input);
    out.push({ id: input.id, input, outcome: { marketplace: input.primaryMarketplace, launchedAt: "2026-06-01T00:00:00.000Z", observedDays: 90, unitsSold: 900, avgSellingPrice: ue.grossPrice, netMargin: ue.netMargin - erosion, tacos: 0.08, roi: ue.roi - 0.1, rating: 4.5 } });
  }
  for (let i = 0; i < 6; i++) {
    const input = variant(i, true);
    const ue = predicted(input);
    out.push({ id: input.id, input, outcome: { marketplace: input.primaryMarketplace, launchedAt: "2026-06-01T00:00:00.000Z", observedDays: 90, unitsSold: 90, avgSellingPrice: ue.grossPrice * 0.9, netMargin: ue.netMargin - erosion, tacos: 0.25, roi: ue.roi - 0.1, rating: 4.1 } });
  }
  return out;
}

describe("calibration · statistics", () => {
  it("AUC by Mann-Whitney with ties counted ½", () => {
    // pairs (w, l): 3>1, 3>2, 2>1, 2=2 → (1 + 1 + 1 + 0.5) / 4 = 0.875
    expect(auc([3, 2], [1, 2])).toBe(0.875);
    expect(auc([1], [2])).toBe(0);
    expect(auc([], [1])).toBeNull();
  });

  it("classifies a launch with the policy thresholds", () => {
    const base = { marketplace: "AMAZON_US" as const, launchedAt: "2026-01-01", observedDays: 90, avgSellingPrice: 20, rating: 4.5 };
    // 1500 units / 90 days × 30.4375 = 507.3 units/month; margin after ads 0.30 − 0.10 = 0.20 ≥ 0.15 → WINNER
    const w = classifyOutcome({ ...base, unitsSold: 1500, netMargin: 0.3, tacos: 0.1 });
    expect(w.outcome).toBe("WINNER");
    expect(w.monthlyUnits).toBeCloseTo(507.29, 2);
    expect(w.marginAfterAds).toBeCloseTo(0.2, 10);
    // 120 units / 90 d = 40.6/month ≤ 50 → LOSER
    expect(classifyOutcome({ ...base, unitsSold: 120, netMargin: 0.3, tacos: 0.1 }).outcome).toBe("LOSER");
    // margin after ads 0.30 − 0.27 = 0.03 ≤ 0.05 → LOSER
    expect(classifyOutcome({ ...base, unitsSold: 1500, netMargin: 0.3, tacos: 0.27 }).outcome).toBe("LOSER");
    expect(classifyOutcome({ ...base, unitsSold: 1500, netMargin: 0.3, tacos: 0.1, discontinued: true }).outcome).toBe("LOSER");
    // sells, margin fine, but a 3.8★ rating → MARGINAL
    expect(classifyOutcome({ ...base, unitsSold: 1500, netMargin: 0.3, tacos: 0.1, rating: 3.8 }).outcome).toBe("MARGINAL");
  });

  it("normalises weights to exactly 100 in steps of 0.5 (largest remainder, ties by id)", () => {
    const ones = Object.fromEntries(Object.keys(DEFAULT_POLICY.weights).map((k) => [k, 1])) as Record<MetricId, number>;
    // 200 half-points / 12 = 16.67 each → 16 each (192) + 8 left to the first 8 ids
    const w = normaliseWeights(ones, 0.5, 0);
    expect(Object.values(w).reduce((a, b) => a + b, 0)).toBe(100);
    expect(w.M01_DEMAND).toBe(8.5);
    expect(w.M08_DIFFERENTIATION).toBe(8.5);
    expect(w.M09_ACQUISITION_COST).toBe(8);
    expect(normaliseWeights(DEFAULT_POLICY.weights, 0.5, 2)).toEqual(DEFAULT_POLICY.weights);
  });
});

describe("calibration · engine", () => {
  it("reports but proposes nothing with too few launches", () => {
    const r = calibratePolicy(dataset().slice(0, 6), { evaluatedAt: AT });
    expect(r.sample.sufficient).toBe(false);
    expect(r.proposal).toBeNull();
    expect(r.proposalReason).toMatch(/hacen falta 12/);
  });

  it("finds the predictive metric, tightens the optimistic margin floor and stays valid and deterministic", () => {
    const records = dataset();
    const r = calibratePolicy(records, { evaluatedAt: AT });
    expect(r.sample).toMatchObject({ mature: 14, classes: { WINNER: 8, MARGINAL: 0, LOSER: 6 }, sufficient: true });
    // λ = 14 / (14 + 30)
    expect(r.sample.lambda).toBeCloseTo(14 / 44, 4);
    const m02 = r.metrics.find((m) => m.id === "M02_COMPETITION")!;
    expect(m02.signal).toBe("INFORMATIVE");
    expect(m02.auc).toBe(1);
    expect(r.forecast.netMargin.bias).toBeCloseTo(-0.05, 6);
    expect(r.forecast.price.bias).toBeCloseTo(-0.6 / 14, 4); // 6 of 14 launches at −10 %

    const p = r.proposal!;
    expect(p).not.toBeNull();
    assertValidPolicy(p.policy);
    expect(p.policy.weights.M02_COMPETITION).toBeGreaterThan(DEFAULT_POLICY.weights.M02_COMPETITION);
    expect(Object.values(p.policy.weights).reduce((a, b) => a + b, 0)).toBe(100);
    // shift = λ × 5 pp = 1.59 pp → floor to 0.5 pp steps = 1.5 pp, unless a winner's prediction is lower
    const minWinner = Math.min(...records.slice(0, 8).map((x) => predicted(x.input).netMargin));
    expect(p.policy.unitEconomics.minNetMargin).toBeLessThan(minWinner);
    expect(p.policy.unitEconomics.minNetMargin).toBeGreaterThan(DEFAULT_POLICY.unitEconomics.minNetMargin);
    expect(p.policy.unitEconomics.netMargin[0]![0]).toBeCloseTo(p.policy.unitEconomics.minNetMargin, 6);
    expect(p.version).toMatch(/^evolvix-2026\.12-cal\.[0-9a-f]{8}$/);
    expect(p.backtest.inSample).toBe(true);
    // no proven winner is knocked out by the proposal
    expect(p.backtest.verdictChanges.filter((c) => c.outcome === "WINNER" && c.to === "REJECT")).toEqual([]);
    // the input-side recommendation about price erosion is not a policy change
    expect(r.recommendations.some((x) => x.includes("precio real"))).toBe(false); // 4.3 % < 5 % gap

    const again = calibratePolicy([...records].reverse(), { evaluatedAt: AT });
    expect(again).toEqual(r);
  });

  it("checks the proposal out of sample: each fold is calibrated without its launches and scored on them", () => {
    const r = calibratePolicy(dataset(), { evaluatedAt: AT });
    const o = r.proposal!.backtest.outOfSample!;
    // 14 mature launches in 5 folds (3,3,3,3,2): every training set has 11-12 launches
    expect(o).toMatchObject({ folds: 5, launches: 14 });
    expect(o.base).toEqual(r.proposal!.backtest.base); // the current policy on the same launches
    expect(o.proposed.scoreAuc).not.toBeNull();
    expect(o.stable).toBe(o.foldsWithProposal >= 3);
    // the folds themselves run without the check (no recursion) and the whole thing is deterministic
    expect(calibratePolicy(dataset(), { evaluatedAt: AT, crossValidate: false }).proposal!.backtest.outOfSample).toBeUndefined();
    expect(calibratePolicy([...dataset()].reverse(), { evaluatedAt: AT }).proposal!.backtest.outOfSample).toEqual(o);
  });

  it("a proposal no training fold can reproduce is marked unstable and scores like the current policy out of sample", () => {
    // 12 launches: enough to propose, but each fold trains on 9-10 (< 12) → no fold proposes
    const records = [...dataset().slice(0, 6), ...dataset().slice(8, 14)];
    const r = calibratePolicy(records, { evaluatedAt: AT });
    const o = r.proposal!.backtest.outOfSample!;
    expect(o.foldsWithProposal).toBe(0);
    expect(o.stable).toBe(false);
    expect(o.proposed).toEqual(o.base);
  });

  it("never relaxes a knockout when the forecast was pessimistic", () => {
    const r = calibratePolicy(dataset(-0.05), { evaluatedAt: AT });
    expect(r.proposal?.policy.unitEconomics.minNetMargin ?? DEFAULT_POLICY.unitEconomics.minNetMargin).toBe(DEFAULT_POLICY.unitEconomics.minNetMargin);
    expect(r.proposal?.changes.some((c) => c.path === "unitEconomics.minNetMargin") ?? false).toBe(false);
    expect(r.recommendations.join(" ")).toMatch(/nunca relaja un knockout/);
  });

  it("keeps launches under 60 days out and rejects bad records with the reason", () => {
    const records = dataset();
    const young = { ...records[0]!, id: "young", outcome: { ...records[0]!.outcome, observedDays: 30 } };
    const otherMarket = { ...records[1]!, id: "other", outcome: { ...records[1]!.outcome, marketplace: MARKETPLACES.find((m) => !records[1]!.input.markets.some((x) => x.marketplace === m))! } };
    const bad = { ...records[2]!, id: "bad", outcome: { ...records[2]!.outcome, tacos: -1 } };
    const r = calibratePolicy([...records, young, otherMarket, bad, records[3]!], { evaluatedAt: AT });
    expect(r.sample.immature).toBe(1);
    expect(r.launches.find((l) => l.id === "young")!.outcome).toBeNull();
    expect(r.sample.invalid.map((i) => i.id).sort()).toEqual(["bad", "open-3", "other"]);
    expect(r.sample.mature).toBe(14);
  });

  it("shadow-evaluates a pipeline under the proposal", () => {
    const r = calibratePolicy(dataset(), { evaluatedAt: AT });
    const shadow = shadowEvaluate([{ id: "a", name: "A", input: variant(0, true) }, { id: "b", name: "B", input: variant(1, false) }], DEFAULT_POLICY, r.proposal!.policy, AT);
    expect(shadow.total).toBe(2);
    expect(shadow.failed).toEqual([]);
    expect(shadow.changed.length).toBeGreaterThan(0);
  });
});
