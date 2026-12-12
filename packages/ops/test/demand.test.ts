import { describe, expect, it } from "vitest";
import { demandSecondOpinion, fitBsrCurve, unitsFromBsr } from "../src/demand.js";

// exact power law units = 200000 · BSR^-0.8 (ln a = ln 200000 ≈ 12.206, b = -0.8)
const law = (bsr: number) => 200_000 * bsr ** -0.8;
const points = [500, 1000, 2000, 4000, 8000, 16000].map((bsr) => ({ bsr, units: law(bsr) }));
const NOW = "2026-12-09T10:00:00.000Z";

describe("mejora 4 · curva BSR → unidades del propio Xray", () => {
  it("recovers an exact power law (R² = 1) and evaluates it", () => {
    const c = fitBsrCurve(points)!;
    expect(c.b).toBeCloseTo(-0.8, 10);
    expect(c.a).toBeCloseTo(Math.log(200_000), 10);
    expect(c.r2).toBeCloseTo(1, 10);
    expect(c).toMatchObject({ points: 6, bsrMin: 500, bsrMax: 16000 });
    // 200000 · 1000^-0.8 = 200000 / 251.19 ≈ 796.2
    expect(unitsFromBsr(c, 1000)).toBeCloseTo(796.21, 1);
  });

  it("refuses too few points, a flat/rising curve or a poor fit (never invents coefficients)", () => {
    expect(fitBsrCurve(points.slice(0, 4))).toBeNull();
    expect(fitBsrCurve(points.map((p) => ({ bsr: p.bsr, units: 100 })))).toBeNull(); // b = 0
    expect(fitBsrCurve(points.map((p, i) => ({ bsr: p.bsr, units: i % 2 ? 50 : 900 })))).toBeNull(); // noise
    expect(fitBsrCurve([...points, { bsr: 0, units: 10 }, { bsr: 100, units: -1 }])!.points).toBe(6); // invalid rows ignored
  });
});

describe("demandSecondOpinion", () => {
  it("consistent within ×1.5, divergent beyond, always estimated", () => {
    const ok = demandSecondOpinion({ helium10Units: 700, bsr: 1000, bsrObservedAt: "2026-12-09T06:00:00.000Z", now: NOW, points });
    expect(ok).toMatchObject({ status: "CONSISTENT", estimatedUnits: 796, estimated: true, extrapolated: false });
    expect(ok.ratio).toBeCloseTo(796.21 / 700, 2);
    const moved = demandSecondOpinion({ helium10Units: 2000, bsr: 1000, bsrObservedAt: "2026-12-09T06:00:00.000Z", now: NOW, points });
    expect(moved.status).toBe("DIVERGENT"); // 796 / 2000 = 0.40 < 1/1.5
    expect(moved.detail).toMatch(/vuelve a exportar Xray/);
    const far = demandSecondOpinion({ helium10Units: 30, bsr: 90000, bsrObservedAt: "2026-12-09T06:00:00.000Z", now: NOW, points });
    expect(far.extrapolated).toBe(true);
  });

  it("says what is missing: Helium 10, a fitted curve or a fresh BSR", () => {
    const at = "2026-12-09T06:00:00.000Z";
    expect(demandSecondOpinion({ helium10Units: null, bsr: 1000, bsrObservedAt: at, now: NOW, points }).status).toBe("NO_HELIUM10");
    expect(demandSecondOpinion({ helium10Units: 700, bsr: 1000, bsrObservedAt: at, now: NOW, points: points.slice(0, 2) }).status).toBe("NO_CURVE");
    expect(demandSecondOpinion({ helium10Units: 700, bsr: null, bsrObservedAt: null, now: NOW, points }).status).toBe("NO_BSR");
    expect(demandSecondOpinion({ helium10Units: 700, bsr: 1000, bsrObservedAt: "2026-12-01T00:00:00.000Z", now: NOW, points }).status).toBe("NO_BSR"); // 8 days old
  });
});
