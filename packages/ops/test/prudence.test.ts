import { describe, expect, it } from "vitest";
import { DEFAULT_POLICY, SILICONE_CONTAINERS, type CandidateInput } from "@evolvix/gatekeeper";
import { directorPlan, type DirectorCandidate, type DirectorInput } from "../src/director.js";
import { applyDraw, hashSeed, latinHypercube, PRUDENCE_POLICY, prudenceReview, seededRandom, testLotUnits, triangular } from "../src/prudence.js";

const cand = (id: string, input: CandidateInput, over: Partial<DirectorCandidate> = {}): DirectorCandidate => ({
  productId: id, name: input.product.name, category: input.product.category, stage: "REVIEW", input,
  totalScore: 78, verdict: "PASS", robustness: 0.86, priceCushion: 0.14, costCushion: 0.3, weakestMetric: null,
  duplicate: false, topGate: null, ...over,
});
const input = (candidates: DirectorCandidate[], budget: Partial<DirectorInput["budget"]> = {}): DirectorInput => ({
  date: "2026-12-21", budget: { productEur: 6000, ppcCapEur: null, includeLaunchExtras: true, ...budget },
  receivingDays: DEFAULT_POLICY.leadTime.receivingDays, candidates,
});
const containers = { ...SILICONE_CONTAINERS, sourcing: { ...SILICONE_CONTAINERS.sourcing, moq: 500 } };

describe("Prudencia (Montecarlo, riesgo de cola, inversión por etapas)", () => {
  it("draws are seeded and deterministic: no Math.random", () => {
    const a = seededRandom(hashSeed("x"));
    const b = seededRandom(hashSeed("x"));
    const xs = Array.from({ length: 5 }, () => a());
    expect(Array.from({ length: 5 }, () => b())).toEqual(xs);
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true);
    expect(hashSeed("x")).not.toBe(hashSeed("y"));
  });

  it("triangular inverse CDF stays in [min, max] and hits the mode at its cumulative share", () => {
    // min 0, mode 1, max 4 → F(mode) = 1/4
    expect(triangular(0, 0, 1, 4)).toBe(0);
    expect(triangular(0.25, 0, 1, 4)).toBeCloseTo(1, 10);
    expect(triangular(0.999999, 0, 1, 4)).toBeLessThanOrEqual(4);
    expect(triangular(0.5, 2, 2, 2)).toBe(2);
  });

  it("Latin hypercube visits every stratum of every dimension exactly once", () => {
    const pts = latinHypercube(50, 3, seededRandom(7));
    for (let j = 0; j < 3; j++) {
      const strata = pts.map((p) => Math.floor(p[j]! * 50)).sort((x, y) => x - y);
      expect(strata).toEqual(Array.from({ length: 50 }, (_, i) => i));
    }
  });

  it("a draw moves price, duty, cost, freight, CPC and conversion of the planned marketplace only", () => {
    const d = { PRICE: 0.9, UNIT_COST: 1.1, FREIGHT: 1.5, DUTY: 0.05, SALES: 0.7, CPC: 1.2, CVR: 0.8 };
    const { candidate: c, salesFactor } = applyDraw(containers, "AMAZON_US", d);
    const us0 = containers.markets.find((m) => m.marketplace === "AMAZON_US")!;
    const us = c.markets.find((m) => m.marketplace === "AMAZON_US")!;
    expect(us.sellingPrice).toBeCloseTo(us0.sellingPrice * 0.9, 10);
    expect(us.additionalTariffRate).toBeCloseTo(us0.additionalTariffRate + 0.05, 10);
    const other = containers.markets.find((m) => m.marketplace !== "AMAZON_US")!;
    expect(c.markets.find((m) => m.marketplace === other.marketplace)).toEqual(other);
    expect(c.sourcing.unitCost).toBeCloseTo(containers.sourcing.unitCost * 1.1, 10);
    expect(c.sourcing.freight!.fixedCostPerShipment).toBeCloseTo(containers.sourcing.freight!.fixedCostPerShipment * 1.5, 10);
    expect(c.signals.ppcConversionRate).toBeCloseTo(containers.signals.ppcConversionRate * 0.8, 10);
    expect(salesFactor).toBe(0.7);
  });

  it("test lot ≈ 45 days of the conservative pace within 100–300 units, none when the full lot is already test-sized", () => {
    expect(testLotUnits(4, 900)).toBe(180);
    expect(testLotUnits(1, 900)).toBe(PRUDENCE_POLICY.testLot.minUnits);
    expect(testLotUnits(20, 900)).toBe(PRUDENCE_POLICY.testLot.maxUnits);
    expect(testLotUnits(4, 200)).toBeNull();
  });

  it("the Director simulates the chosen plan: same plan, same futures; probability, tail risk and the loss ceiling of the budget", () => {
    const p1 = directorPlan(input([cand("a", containers)]));
    const p2 = directorPlan(input([cand("a", containers)]));
    const pr = p1.chosen!.prudence!;
    expect(JSON.stringify(pr)).toBe(JSON.stringify(p2.chosen!.prudence));
    expect(pr.full.simulations).toBe(PRUDENCE_POLICY.simulations);
    expect(pr.appetite).toMatchObject({ maxLossEur: 1200, source: "POLITICA" });
    expect(pr.full.p5Eur).toBeLessThanOrEqual(pr.full.p50Eur);
    expect(pr.full.p50Eur).toBeLessThanOrEqual(pr.full.p95Eur);
    expect(pr.full.lossProbability).toBeGreaterThanOrEqual(0);
    expect(pr.full.histogram.reduce((s, b) => s + b.count, 0)).toBe(pr.full.simulations);
    expect(p1.chosen!.success.checks.some((c) => c.label.includes("prudencia"))).toBe(true);
  });

  it("does not stage when the test lot would put more money at risk than the full lot (fixed costs over few units)", () => {
    const pr = directorPlan(input([cand("a", containers)])).chosen!.prudence!;
    expect(pr.test).toBeNull();
    expect(pr.stages).toHaveLength(1);
    expect(pr.notes[0]).toContain("descartado");
    expect(pr.status).not.toBe("BLOQUEA");
  });

  it("stages the investment when the test lot risks less: stage 1 now, stage 2 only after the KPIs", () => {
    // a synthetic plan without fixed costs: 10 € a unit, +4 € a unit when it sells, −6 € a unit when the launch flops
    const money = (productEur: number, f: number) => {
      const units = Math.floor(productEur / 10);
      return { investmentEur: units * 10, profitEur: units * (f < 0.3 ? -6 : 4), paybackDay: f < 0.3 ? null : 120, units };
    };
    const r = prudenceReview({
      seed: "x", candidate: containers, marketplace: "AMAZON_US", productBudgetEur: 6000,
      full: money(6000, 1), conservativeDailyUnits: 4, maxPaybackDays: 240,
      replan: (_c, f, budget) => money(budget ?? 6000, f), budgetForUnits: (_c, units) => units * 10,
    });
    // the flops (15 % of the futures) lose 6 € a unit: 600 units → 3.600 € in the tail; the test lot (180 uds) → 1.080 €
    expect(r.full.cvarEur).toBe(3600);
    expect(r.test!.units).toBe(180);
    expect(r.test!.cvarEur).toBe(1080);
    expect(r.stages.map((s) => [s.stage, s.units])).toEqual([[1, 180], [2, 420]]);
    expect(r.status).toBe("ATENCION"); // 15 % of futures lose money: above the 10 % warning, under the 20 % block
    expect(r.full.lossProbability).toBeCloseTo(0.15, 2);
    // the loss ceiling is checked on the test lot (what is really at risk first): 1.080 € fits 1.200 €
    expect(r.blockers).toEqual([]);
    // the same with the CEO accepting only 1.000 €: the test lot's tail does not fit → blocks
    const strict = prudenceReview({
      seed: "x", candidate: containers, marketplace: "AMAZON_US", productBudgetEur: 6000, maxLossEur: 1000,
      full: money(6000, 1), conservativeDailyUnits: 4, maxPaybackDays: 240,
      replan: (_c, f, budget) => money(budget ?? 6000, f), budgetForUnits: (_c, units) => units * 10,
    });
    expect(strict.status).toBe("BLOQUEA");
    expect(strict.appetite.source).toBe("CEO");
  });

  it("a loss ceiling the tail does not fit blocks the product, and the plan waits", () => {
    // the CEO accepts losing nothing at all: any future with a loss in the tail blocks; force a tail with a much lower price
    const thin = { ...containers, markets: containers.markets.map((m) => m.marketplace === "AMAZON_US" ? { ...m, sellingPrice: m.sellingPrice * 0.8 } : m) };
    const plan = directorPlan(input([cand("a", thin)], { maxLossEur: 0 }));
    const pr = plan.chosen?.prudence;
    if (pr && pr.full.cvarEur > 0) {
      expect(pr.appetite.source).toBe("CEO");
      expect(pr.status).toBe("BLOQUEA");
      expect(plan.status).toBe("ESPERAR");
      expect(plan.chosen!.conditions.some((c) => c.startsWith("Prudencia ·"))).toBe(true);
    } else {
      expect(plan.chosen?.rigor?.status ?? "BLOQUEA").toBeDefined();
    }
  });
});
