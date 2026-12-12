import { describe, expect, it } from "vitest";
import { evaluateCandidate, GatekeeperInputError } from "../src/engine.js";
import { assertValidPolicy, DEFAULT_POLICY } from "../src/policy.js";
import { MAGNESIUM_GUMMIES, NECK_FAN, OFFICE_CHAIR, SANDBOX_CANDIDATES, SILICONE_CONTAINERS } from "../src/sandbox/candidates.js";
import { AT, candidate, evaluate } from "./helpers.js";

describe("policy", () => {
  it("default policy is valid: 12 weights summing to 100", () => {
    expect(() => assertValidPolicy(DEFAULT_POLICY)).not.toThrow();
    expect(Object.keys(DEFAULT_POLICY.weights)).toHaveLength(12);
  });
  it("rejects policies whose weights do not sum to 100", () => {
    const bad = structuredClone(DEFAULT_POLICY);
    bad.weights.M01_DEMAND = 20;
    expect(() => assertValidPolicy(bad)).toThrow(/sum to 108/);
  });
});

describe("engine", () => {
  it("evaluates exactly 12 metrics and total = Σ points", () => {
    const r = evaluate();
    expect(r.metrics).toHaveLength(12);
    const sum = r.metrics.reduce((s, m) => s + m.points, 0);
    expect(r.totalScore).toBeCloseTo(sum, 6);
    expect(r.totalScore).toBeGreaterThanOrEqual(0);
    expect(r.totalScore).toBeLessThanOrEqual(100);
  });

  it("is deterministic: identical input → identical result & hash", () => {
    const a = evaluateCandidate(SILICONE_CONTAINERS, { evaluatedAt: AT });
    const b = evaluateCandidate(structuredClone(SILICONE_CONTAINERS), { evaluatedAt: AT });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.inputHash).toMatch(/^[a-f0-9]{64}$/);
  });

  it("hash changes with input and with policy version", () => {
    const a = evaluate();
    const b = evaluate((c) => { c.markets[0]!.sellingPrice = 25.49; });
    expect(a.inputHash).not.toBe(b.inputHash);
    const p2 = { ...structuredClone(DEFAULT_POLICY), version: "test-x" };
    expect(evaluate(undefined, p2).inputHash).not.toBe(a.inputHash);
  });

  it("perfect score cannot exceed the weight of any metric", () => {
    for (const m of evaluate().metrics) {
      expect(m.points).toBeLessThanOrEqual(m.weight);
      expect(m.score).toBeGreaterThanOrEqual(0);
      expect(m.score).toBeLessThanOrEqual(1);
    }
  });

  it("uses the injected clock", () => {
    expect(evaluate().evaluatedAt).toBe(AT);
  });
});

describe("verdicts", () => {
  it("baseline silicone containers PASS", () => {
    const r = evaluate();
    expect(r.verdict).toBe("PASS");
    expect(r.totalScore).toBeGreaterThanOrEqual(70);
  });
  it("any knockout → REJECT regardless of score", () => {
    const r = evaluate((c) => { c.legal.patentRisk = "HIGH"; });
    expect(r.totalScore).toBeGreaterThan(55);
    expect(r.verdict).toBe("REJECT");
  });
  it("missing data blocks PASS → REVIEW", () => {
    const r = evaluate((c) => { delete c.reviews; });
    expect(r.verdict).toBe("REVIEW");
    expect(r.verdictReasons.some((x) => x.includes("M08_DIFFERENTIATION"))).toBe(true);
  });
  it("WARN flag blocks PASS → REVIEW", () => {
    const r = evaluate((c) => { c.signals.competitors[3]!.isAmazonRetail = true; });
    expect(r.verdict).toBe("REVIEW");
  });
  it("score below review threshold → REJECT", () => {
    const strict = structuredClone(DEFAULT_POLICY);
    strict.verdict = { passMinScore: 95, reviewMinScore: 90 };
    expect(evaluate(undefined, strict).verdict).toBe("REJECT");
  });
});

describe("input validation", () => {
  it("rejects a primary marketplace not present in markets", () => {
    expect(() => evaluateCandidate(candidate((c) => { c.primaryMarketplace = "AMAZON_IT"; }), { evaluatedAt: AT }))
      .toThrow(GatekeeperInputError);
  });
  it("rejects FOB without a freight quote and invalid rates", () => {
    expect(() => evaluateCandidate(candidate((c) => { delete c.sourcing.freight; }), { evaluatedAt: AT })).toThrow(/freight/);
    expect(() => evaluateCandidate(candidate((c) => { c.markets[0]!.returnRate = 1.4; }), { evaluatedAt: AT })).toThrow(GatekeeperInputError);
  });
  it("rejects duplicate marketplaces", () => {
    expect(() => evaluateCandidate(candidate((c) => { c.markets.push(structuredClone(c.markets[0]!)); }), { evaluatedAt: AT }))
      .toThrow(/duplicate/);
  });
});

describe("SANDBOX candidates", () => {
  const results = Object.fromEntries(SANDBOX_CANDIDATES.map((c) => [c.id, evaluateCandidate(c, { evaluatedAt: AT })]));
  it("all sandbox candidates validate and evaluate", () => {
    expect(Object.keys(results)).toHaveLength(SANDBOX_CANDIDATES.length);
  });
  it("silicone containers pass", () => expect(results[SILICONE_CONTAINERS.id]!.verdict).toBe("PASS"));
  it("neck fan fails unit economics", () => {
    const r = results[NECK_FAN.id]!;
    expect(r.verdict).toBe("REJECT");
    expect(r.knockouts.map((k) => k.code)).toEqual(expect.arrayContaining(["NET_MARGIN_BELOW_MIN", "ROI_BELOW_MIN"]));
  });
  it("office chair is rejected for oversize and negative margin", () => {
    expect(results[OFFICE_CHAIR.id]!.knockouts.map((k) => k.code)).toEqual(expect.arrayContaining(["OVERSIZE", "NET_MARGIN_BELOW_MIN"]));
  });
  it("magnesium gummies go to REVIEW because expected ACOS exceeds break-even", () => {
    const r = results[MAGNESIUM_GUMMIES.id]!;
    expect(r.verdict).toBe("REVIEW");
    expect(r.flags.map((f) => f.code)).toContain("ACOS_ABOVE_BREAK_EVEN");
  });
});
