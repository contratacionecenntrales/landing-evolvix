import { describe, expect, it } from "vitest";
import {
  applyScenario, breakingPoints, comparePortfolios, computeUnitEconomics, DEFAULT_POLICY, evaluateCandidate, evaluatePortfolio,
  MAGNESIUM_GUMMIES, NECK_FAN, OFFICE_CHAIR, PORTFOLIO_POLICY, SILICONE_CONTAINERS, type CandidateInput, type PortfolioPolicy,
} from "../src/index.js";

const AT = "2026-12-07T00:00:00.000Z";
const scenario = (id: string) => PORTFOLIO_POLICY.scenarios.find((s) => s.id === id)!;
const primaryUe = (c: CandidateInput, priceFactor = 1, costFactor = 1) => {
  const m = c.markets.find((x) => x.marketplace === c.primaryMarketplace)!;
  return computeUnitEconomics(c.product, { ...c.sourcing, unitCost: c.sourcing.unitCost * costFactor }, { ...m, sellingPrice: m.sellingPrice * priceFactor }, c.fx);
};

describe("applyScenario (deterministic shocks)", () => {
  it("price war scales every price; the US tariff shock only touches US marketplaces; the original is untouched", () => {
    const pw = applyScenario(SILICONE_CONTAINERS, scenario("PRICE_WAR"));
    // 24.99 × 0.9 = 22.491
    expect(pw.markets[0]!.sellingPrice).toBeCloseTo(22.491, 10);
    expect(SILICONE_CONTAINERS.markets[0]!.sellingPrice).toBe(24.99);
    const t = applyScenario(SILICONE_CONTAINERS, scenario("TARIFF_UP"));
    // AMAZON_US 0.25 + 0.10 = 0.35 · AMAZON_DE stays 0
    expect(t.markets.find((m) => m.marketplace === "AMAZON_US")!.additionalTariffRate).toBeCloseTo(0.35, 12);
    expect(t.markets.find((m) => m.marketplace === "AMAZON_DE")!.additionalTariffRate).toBe(0);
  });
  it("freight ×2 on the rate, ×1.5 on fixed costs; USD +8 % moves EUR and GBP per USD; returns capped at 1", () => {
    const f = applyScenario(SILICONE_CONTAINERS, scenario("FREIGHT_SPIKE"));
    // 120 $/CBM × 2 = 240 · 1200 $ × 1.5 = 1800
    expect(f.sourcing.freight).toMatchObject({ ratePerCbm: 240, fixedCostPerShipment: 1800 });
    const u = applyScenario(SILICONE_CONTAINERS, scenario("USD_STRONG"));
    // 0.92 × 1.08 = 0.9936 · 0.79 × 1.08 = 0.8532
    expect(u.fx.EUR).toBeCloseTo(0.9936, 12);
    expect(u.fx.GBP).toBeCloseTo(0.8532, 12);
    const r = applyScenario({ ...SILICONE_CONTAINERS, markets: [{ ...SILICONE_CONTAINERS.markets[0]!, returnRate: 0.8 }] }, scenario("RETURNS_UP"));
    expect(r.markets[0]!.returnRate).toBe(1);
  });
});

describe("breakingPoints (bisection on the primary marketplace)", () => {
  it("the price cushion is exactly where margin or ROI meets the knockout floor", () => {
    const bp = breakingPoints(SILICONE_CONTAINERS);
    expect(bp.maxPriceDropCapped).toBe(false);
    // just inside the cushion still passes, just outside fails (round4 of the bisection result)
    const inside = primaryUe(SILICONE_CONTAINERS, 1 - (bp.maxPriceDrop - 0.0001));
    const outside = primaryUe(SILICONE_CONTAINERS, 1 - (bp.maxPriceDrop + 0.0001));
    expect(inside.netMargin >= 0.3 && inside.roi >= 1).toBe(true);
    expect(outside.netMargin >= 0.3 && outside.roi >= 1).toBe(false);
    // minimum viable price = 24.99 × (1 − cushion)
    expect(bp.minViablePrice).toBeCloseTo(24.99 * (1 - bp.maxPriceDrop), 1);
    const c = primaryUe(SILICONE_CONTAINERS, 1, 1 + bp.maxCostIncrease + 0.0001);
    expect(c.netMargin >= 0.3 && c.roi >= 1).toBe(false);
    expect(bp.priceRiseNeeded).toBeNull();
  });
  it("a failing candidate gets no cushion and the price rise it needs (neck fan: $29.99 → ≈ $36.19, the CFO's floor)", () => {
    const bp = breakingPoints(NECK_FAN);
    expect(bp).toMatchObject({ maxPriceDrop: 0, maxCostIncrease: 0 });
    expect(bp.priceRiseNeeded).toBeGreaterThan(0);
    expect(bp.minViablePrice).toBeCloseTo(36.19, 1);
    const at = primaryUe(NECK_FAN, 1 + bp.priceRiseNeeded!);
    expect(at.netMargin).toBeGreaterThanOrEqual(0.3 - 1e-6);
  });
});

describe("evaluatePortfolio (bulk analysis in rounds)", () => {
  const run = () => evaluatePortfolio(
    [SILICONE_CONTAINERS, NECK_FAN, OFFICE_CHAIR, MAGNESIUM_GUMMIES, { ...SILICONE_CONTAINERS, id: "copy-of-silicone" }, { id: "broken", product: {} }],
    { evaluatedAt: AT },
  );

  it("funnel of 4 rounds: knockouts, duplicates and invalid rows stop early, with the reason", () => {
    const r = run();
    expect(r.stats).toMatchObject({ submitted: 6, valid: 5, finalists: 2 });
    expect(r.invalid).toHaveLength(1);
    expect(r.invalid[0]).toMatchObject({ index: 5, candidateId: "broken" });
    expect(r.funnel.map((f) => [f.round, f.entered, f.passed])).toEqual([["HARD_FILTER", 5, 2], ["QUALITY", 2, 2], ["STRESS", 2, 2], ["CUSHION", 2, 2]]);
    const copy = r.entries.find((e) => e.candidateId === "copy-of-silicone")!;
    expect(copy).toMatchObject({ duplicateOf: "sbx-silicone-containers", eliminatedIn: "HARD_FILTER", finalist: false });
    const fan = r.entries.find((e) => e.candidateId === "sbx-neck-fan")!;
    expect(fan.eliminatedIn).toBe("HARD_FILTER");
    expect(fan.rounds[0]!.reason).toMatch(/NET_MARGIN_BELOW_MIN/);
    expect(r.stats.knockouts[0]).toEqual({ code: "NET_MARGIN_BELOW_MIN", count: 2 });
    // median robustness only over the candidates that clear round 1 (silicone 0.8571, gummies 1 → lower middle)
    expect(r.stats.medianRobustness).toBe(0.8571);
  });

  it("base = the real Gatekeeper; robustness = scenarios that keep the economics / scenarios", () => {
    const r = run();
    const s = r.entries.find((e) => e.candidateId === "sbx-silicone-containers")!;
    const gk = evaluateCandidate(SILICONE_CONTAINERS, { evaluatedAt: AT });
    expect(s.base.totalScore).toBe(gk.totalScore);
    expect(s.inputHash).toBe(gk.inputHash);
    expect(s.scenarios).toHaveLength(7);
    // only the severe combination breaks it: 6 / 7 = 0.8571
    expect(s.scenarios.filter((x) => !x.passesEconomics).map((x) => x.id)).toEqual(["SEVERE"]);
    expect(s.robustness).toBe(0.8571);
    // every scenario is itself a full Gatekeeper run on the shocked input
    expect(s.scenarios[0]!.totalScore).toBe(evaluateCandidate(applyScenario(SILICONE_CONTAINERS, scenario("PRICE_WAR")), { evaluatedAt: AT }).totalScore);
  });

  it("portfolio score = Σ policy weight × component; finalists rank first; deterministic", () => {
    const r = run();
    const w = PORTFOLIO_POLICY.ranking.weights;
    for (const e of r.entries) {
      const c = e.components;
      expect(e.portfolioScore).toBeCloseTo(w.score * c.score + w.robustness * c.robustness + w.priceCushion * c.priceCushion + w.crossMarket * c.crossMarket, 4);
      // score component = total / 100 · cushion component = min(1, drop / 0.25)
      expect(c.score).toBeCloseTo(e.base.totalScore / 100, 4);
      expect(c.priceCushion).toBeCloseTo(Math.min(1, e.breakingPoints.maxPriceDrop / 0.25), 4);
    }
    expect(r.entries.slice(0, 2).every((e) => e.finalist)).toBe(true);
    expect(r.entries.map((e) => e.rank)).toEqual([1, 2, 3, 4, 5]);
    expect(JSON.stringify(run())).toBe(JSON.stringify(r));
  });

  it("round-over-round comparison and the policy guards", () => {
    const first = evaluatePortfolio([SILICONE_CONTAINERS, NECK_FAN], { evaluatedAt: AT });
    // second round: the neck fan comes back 25 % dearer and clears the floors
    const fan2 = { ...NECK_FAN, markets: NECK_FAN.markets.map((m) => ({ ...m, sellingPrice: m.sellingPrice * 1.25 })) };
    const second = evaluatePortfolio([SILICONE_CONTAINERS, fan2, MAGNESIUM_GUMMIES], { evaluatedAt: AT });
    const d = comparePortfolios(first, second);
    expect(d.added).toEqual(["sbx-magnesium-gummies"]);
    expect(d.removed).toEqual([]);
    const fan = d.moved.find((m) => m.candidateId === "sbx-neck-fan")!;
    expect(fan.scoreDelta).toBeGreaterThan(0);
    expect(fan.prevVerdict).toBe("REJECT");

    const tiny: PortfolioPolicy = { ...PORTFOLIO_POLICY, maxCandidates: 1 };
    expect(() => evaluatePortfolio([SILICONE_CONTAINERS, NECK_FAN], { evaluatedAt: AT, portfolioPolicy: tiny })).toThrow(/Demasiados candidatos/);
    const bad: PortfolioPolicy = { ...PORTFOLIO_POLICY, ranking: { ...PORTFOLIO_POLICY.ranking, weights: { score: 1, robustness: 1, priceCushion: 0, crossMarket: 0 } } };
    expect(() => evaluatePortfolio([], { evaluatedAt: AT, portfolioPolicy: bad })).toThrow(/sum to 2/);
    expect(evaluatePortfolio([], { evaluatedAt: AT, policy: DEFAULT_POLICY }).stats.medianRobustness).toBeNull();
  });
});
