import { describe, expect, it } from "vitest";
import { piecewise, weightedMean } from "../src/math/interpolate.js";
import { coefficientOfVariation, mean, median, percentile, round2, stdDev } from "../src/math/stats.js";
import { canonicalJson, sha256 } from "../src/math/hash.js";

describe("piecewise", () => {
  const up = [[0, 0], [10, 1]] as const;
  const down = [[1, 1], [2, 0.5], [4, 0]] as const;
  it("clamps outside the domain", () => {
    expect(piecewise(-5, up)).toBe(0);
    expect(piecewise(50, up)).toBe(1);
  });
  it("interpolates linearly between breakpoints", () => {
    expect(piecewise(2.5, up)).toBeCloseTo(0.25);
    expect(piecewise(1.5, down)).toBeCloseTo(0.75);
    expect(piecewise(3, down)).toBeCloseTo(0.25);
  });
  it("hits breakpoints exactly", () => {
    expect(piecewise(2, down)).toBe(0.5);
  });
  it("rejects unsorted curves and non-finite values", () => {
    expect(() => piecewise(1, [[2, 0], [1, 1]])).toThrow();
    expect(() => piecewise(Number.NaN, up)).toThrow();
  });
});

describe("weightedMean", () => {
  it("re-normalises when components are missing", () => {
    expect(weightedMean([{ value: 1, weight: 0.6 }, { value: 0, weight: 0.4 }])).toBeCloseTo(0.6);
    expect(weightedMean([{ value: 1, weight: 0.6 }, { value: undefined, weight: 0.4 }])).toBe(1);
    expect(weightedMean([{ value: undefined, weight: 1 }])).toBeUndefined();
  });
});

describe("stats", () => {
  it("computes population σ and CV", () => {
    // xs = 2,4,4,4,5,5,7,9 → μ = 5, σ = 2 (classic example)
    const xs = [2, 4, 4, 4, 5, 5, 7, 9];
    expect(mean(xs)).toBe(5);
    expect(stdDev(xs)).toBe(2);
    expect(coefficientOfVariation(xs)).toBeCloseTo(0.4);
    expect(coefficientOfVariation([0, 0])).toBe(0);
  });
  it("percentile matches Excel PERCENTILE.INC", () => {
    expect(percentile([1, 2, 3, 4], 0.75)).toBeCloseTo(3.25);
    expect(median([5, 1, 3])).toBe(3);
  });
  it("round2 handles binary floating-point edge cases", () => {
    expect(round2(1.005)).toBe(1.01);
  });
});

describe("hash", () => {
  it("is independent of key order", () => {
    expect(canonicalJson({ b: 1, a: { d: 2, c: 3 } })).toBe('{"a":{"c":3,"d":2},"b":1}');
    expect(sha256({ x: 1, y: 2 })).toBe(sha256({ y: 2, x: 1 }));
    expect(sha256({ x: 1 })).not.toBe(sha256({ x: 2 }));
  });
});
