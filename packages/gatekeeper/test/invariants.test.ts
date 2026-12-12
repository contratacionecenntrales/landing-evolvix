import { describe, expect, it } from "vitest";
import { decideVerdict, DEFAULT_POLICY, evaluateCandidate, SANDBOX_CANDIDATES, type CandidateInput } from "../src/index.js";

/**
 * Director's audit, kept as a test: a deterministic grid of extreme variants (price ×0.3–×5, unit cost ×0.2–×8,
 * FOB/EXW/DDP, empty market data) must keep the engine's invariants. `pnpm --filter @evolvix/gatekeeper stress`
 * runs the full sweep with a report.
 */
const AT = "2026-12-07T00:00:00.000Z";
const SEA = { mode: "SEA_LCL" as const, ratePerCbm: 120, currency: "USD" as const, transitDays: 30, fixedCostPerShipment: 1200, insuranceRate: 0.004 };

function* grid(): Generator<CandidateInput> {
  for (const c of SANDBOX_CANDIDATES) for (const pm of [0.3, 1, 5]) for (const cm of [0.2, 1, 8]) for (const inc of ["FOB", "EXW", "DDP"] as const) for (const empty of [false, true]) {
    const v: CandidateInput = structuredClone(c);
    v.id = `${c.id}|${pm}|${cm}|${inc}|${empty}`;
    v.markets = v.markets.map((m) => ({ ...m, sellingPrice: m.sellingPrice * pm }));
    v.sourcing = { ...v.sourcing, unitCost: v.sourcing.unitCost * cm, incoterm: inc };
    if (inc === "DDP") v.sourcing.ddpTransitDays = 25; else v.sourcing.freight ??= SEA;
    if (empty) {
      v.signals = { ...v.signals, competitors: [], keywords: [], monthlySales12m: [], monthlyUnits: 0, bsr90dAvg: 0, bsr365dAvg: 0, ppcConversionRate: 0 };
      delete v.social; delete v.reviews;
    }
    yield v;
  }
}

describe("engine invariants over an extreme grid", () => {
  it("scores stay finite and in range, the verdict follows the rule, profit rises with price, results are deterministic", () => {
    let n = 0;
    for (const v of grid()) {
      n++;
      const r = evaluateCandidate(v, { evaluatedAt: AT });
      expect(Number.isFinite(r.totalScore) && r.totalScore >= 0 && r.totalScore <= 100).toBe(true);
      expect(Math.abs(r.metrics.reduce((s, m) => s + m.points, 0) - r.totalScore)).toBeLessThan(0.011);
      for (const m of r.metrics) {
        expect(m.score >= 0 && m.score <= 1).toBe(true);
        for (const c of Object.values(m.components)) expect(Number.isFinite(c) && c >= 0 && c <= 1 + 1e-9).toBe(true);
      }
      expect(r.verdict).toBe(decideVerdict(r.totalScore, r.metrics, DEFAULT_POLICY).verdict);
      if (r.verdict === "PASS") expect(r.knockouts.length === 0 && r.metrics.every((m) => m.dataComplete)).toBe(true);
      const ue = r.unitEconomics[v.primaryMarketplace]!;
      if (ue.netMargin < DEFAULT_POLICY.unitEconomics.minNetMargin) expect(r.knockouts.some((k) => k.code === "NET_MARGIN_BELOW_MIN")).toBe(true);
      const up = structuredClone(v);
      up.markets = up.markets.map((m) => ({ ...m, sellingPrice: m.sellingPrice * 1.1 }));
      expect(evaluateCandidate(up, { evaluatedAt: AT }).unitEconomics[v.primaryMarketplace]!.netProfit).toBeGreaterThanOrEqual(ue.netProfit - 1e-9);
      expect(evaluateCandidate(v, { evaluatedAt: AT }).inputHash).toBe(r.inputHash);
    }
    expect(n).toBe(216);
  });
});
