import { describe, expect, it } from "vitest";
import { evaluate, metric } from "./helpers.js";

describe("M01 demand", () => {
  it("scores units, BSR trend and TikTok growth with the policy mix", () => {
    const m = metric(evaluate(), "M01_DEMAND");
    // units 650 → 0.9 + (50/400)·0.1 = 0.9125 · BSR ratio 1800/2300 = 0.7826 → 1 − (0.0826/0.3)·0.4 = 0.88986
    // TikTok +18 % → 0.5 + (0.18/0.5)·0.5 = 0.68 → 0.6·0.9125 + 0.25·0.88986 + 0.15·0.68
    expect(m.components.units).toBeCloseTo(0.9125, 6);
    expect(m.components.bsrTrend).toBeCloseTo(1 - ((1800 / 2300 - 0.7) / 0.3) * 0.4, 6);
    expect(m.components.tiktok).toBeCloseTo(0.68, 6);
    expect(m.score).toBeCloseTo(0.6 * 0.9125 + 0.25 * (1 - ((1800 / 2300 - 0.7) / 0.3) * 0.4) + 0.15 * 0.68, 4);
  });
  it("redistributes the TikTok weight when trend data is absent", () => {
    const m = metric(evaluate((c) => { delete c.signals.tiktokTrendGrowth30d; }), "M01_DEMAND");
    expect(m.flags.map((f) => f.code)).toContain("NO_TIKTOK_TREND");
    expect(m.dataComplete).toBe(true);
    expect(m.components.tiktok).toBeUndefined();
  });
  it("flags missing BSR as insufficient data", () => {
    const m = metric(evaluate((c) => { c.signals.bsr365dAvg = 0; }), "M01_DEMAND");
    expect(m.dataComplete).toBe(false);
  });
});

describe("M02 competition", () => {
  it("penalises Amazon Retail presence", () => {
    const base = metric(evaluate(), "M02_COMPETITION");
    const amz = metric(evaluate((c) => { c.signals.competitors[0]!.isAmazonRetail = true; }), "M02_COMPETITION");
    expect(amz.score).toBeCloseTo(base.score * 0.5, 3);
    expect(amz.flags.map((f) => f.code)).toContain("AMAZON_RETAIL_PRESENT");
  });
  it("computes top-3 revenue share", () => {
    const m = metric(evaluate(), "M02_COMPETITION");
    const revs = [61000, 38000, 22500, 18800, 9100, 27400, 6200, 4800, 7300, 2100];
    const total = revs.reduce((a, b) => a + b, 0);
    expect(m.observed.top3Share).toBeCloseTo((61000 + 38000 + 27400) / total, 10);
    expect(m.observed.sellersOverReviewThreshold).toBe(5);
  });
  it("no competitor data → insufficient", () => {
    expect(metric(evaluate((c) => { c.signals.competitors = []; }), "M02_COMPETITION").dataComplete).toBe(false);
  });
});

describe("M03 unit economics (knockouts)", () => {
  it("knocks out margin < 30 %", () => {
    const r = evaluate((c) => { c.markets[0]!.sellingPrice = 17.99; });
    const m = metric(r, "M03_UNIT_ECONOMICS");
    expect(m.knockouts.map((k) => k.code)).toContain("NET_MARGIN_BELOW_MIN");
    expect(r.verdict).toBe("REJECT");
  });
  it("knocks out ROI < 100 % even with margin ≥ 30 %", () => {
    // Expensive COGS with high price: margin can stay > 30 % while ROI < 100 %.
    const r = evaluate((c) => {
      c.sourcing.unitCost = 30;
      c.markets[0]!.sellingPrice = 99.99;
      c.markets[0]!.fulfillmentFee = 5;
    });
    const ue = r.unitEconomics.AMAZON_US!;
    expect(ue.netMargin).toBeGreaterThan(0.3);
    expect(ue.roi).toBeLessThan(1);
    expect(metric(r, "M03_UNIT_ECONOMICS").knockouts.map((k) => k.code)).toEqual(["ROI_BELOW_MIN"]);
  });
  it("notes estimated fulfilment fee", () => {
    expect(metric(evaluate(), "M03_UNIT_ECONOMICS").flags.map((f) => f.code)).toContain("FULFILLMENT_FEE_ESTIMATED");
  });
});

describe("M04 seasonality", () => {
  it("flat demand scores 1", () => {
    const m = metric(evaluate((c) => { c.signals.monthlySales12m = Array(12).fill(1000); }), "M04_SEASONALITY");
    expect(m.score).toBe(1);
  });
  it("single-month spike is flagged and penalised", () => {
    const m = metric(evaluate((c) => { c.signals.monthlySales12m = [100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 3000, 100]; }), "M04_SEASONALITY");
    expect(m.flags.map((f) => f.code)).toContain("SINGLE_MONTH_SPIKE");
    expect(m.score).toBe(0);
  });
  it("requires exactly 12 months", () => {
    expect(metric(evaluate((c) => { c.signals.monthlySales12m = [1, 2, 3]; }), "M04_SEASONALITY").dataComplete).toBe(false);
  });
});

describe("M05 virality", () => {
  it("uses TikTok US economics for affiliate headroom", () => {
    const r = evaluate();
    const tt = r.unitEconomics.TIKTOK_US!;
    const m = metric(r, "M05_VIRALITY");
    expect(m.observed.economicsMarketplace).toBe("TIKTOK_US");
    expect(m.observed.marginAfterTargetAffiliate).toBeCloseTo((tt.netProfit + tt.affiliateCost - 0.2 * tt.netRevenue) / tt.netRevenue, 10);
  });
  it("missing social signals → insufficient data", () => {
    expect(metric(evaluate((c) => { delete c.social; }), "M05_VIRALITY").dataComplete).toBe(false);
  });
});

describe("M06 logistics", () => {
  it("applies hazmat penalties and flags", () => {
    const m = metric(evaluate((c) => {
      Object.assign(c.product.attributes, { containsBattery: true, lithiumBattery: true, fragile: true });
    }), "M06_LOGISTICS");
    expect(m.score).toBeCloseTo(0.85 - 0.25 - 0.25, 10);
    expect(m.flags.map((f) => f.code)).toContain("HAZMAT_REVIEW");
  });
  it("oversize is a knockout under the default policy", () => {
    const r = evaluate((c) => { c.product.dimensions = { lengthCm: 70, widthCm: 40, heightCm: 30, weightKg: 6 }; });
    expect(metric(r, "M06_LOGISTICS").knockouts.map((k) => k.code)).toEqual(["OVERSIZE"]);
  });
});

describe("M07 legal & compliance", () => {
  it("HIGH patent risk is a knockout", () => {
    const r = evaluate((c) => { c.legal.patentRisk = "HIGH"; });
    expect(metric(r, "M07_LEGAL_COMPLIANCE").knockouts.map((k) => k.code)).toContain("PATENT_RISK_HIGH");
    expect(r.verdict).toBe("REJECT");
  });
  it("a non-feasible certification is a knockout", () => {
    const r = evaluate((c) => { c.legal.certificationStatus = { EU_FCM: "NOT_FEASIBLE" }; });
    expect(r.knockouts.map((k) => k.code)).toContain("CERT_NOT_FEASIBLE_EU_FCM");
  });
  it("trademark conflict multiplies the IP component", () => {
    const m = metric(evaluate((c) => { c.legal.trademarkConflict = true; }), "M07_LEGAL_COMPLIANCE");
    expect(m.components.ip).toBeCloseTo(0.8 * 0.3, 10);
  });
  it("obtained certifications reduce the burden", () => {
    const pending = metric(evaluate(), "M07_LEGAL_COMPLIANCE");
    const done = metric(evaluate((c) => {
      c.legal.certificationStatus = { US_FDA_FOOD_CONTACT: "OBTAINED", EU_FCM: "OBTAINED" };
    }), "M07_LEGAL_COMPLIANCE");
    expect(done.components.burden).toBeGreaterThan(pending.components.burden!);
  });
});

describe("M08 differentiation", () => {
  it("only counts solvable defects whose fix ≤ 15 % of COGS", () => {
    const m = metric(evaluate(), "M08_DIFFERENTIATION");
    // max fix = 0.15 × 3.10 = 0.465 → leaks (0.32) + smell (0.12) = 0.44
    expect(m.observed.solvableCoverage).toBeCloseTo(0.44, 10);
    const pricey = metric(evaluate((c) => { c.reviews!.defectClusters[0]!.fixCostPerUnit = 0.5; }), "M08_DIFFERENTIATION");
    expect(pricey.observed.solvableCoverage).toBeCloseTo(0.12, 10);
  });
});

describe("M09 acquisition cost", () => {
  it("expected ACOS = volume-weighted CPC / (CVR × price)", () => {
    const r = evaluate();
    const m = metric(r, "M09_ACQUISITION_COST");
    const kws = [[18200, 0.92], [14900, 1.05], [6100, 0.81], [4300, 0.88], [2200, 0.74]] as const;
    const vol = kws.reduce((s, [v]) => s + v, 0);
    const cpc = kws.reduce((s, [v, c]) => s + v * c, 0) / vol;
    expect(m.observed.weightedCpc).toBeCloseTo(cpc, 10);
    expect(m.observed.expectedAcos).toBeCloseTo(cpc / (0.12 * 24.99), 10);
    expect(m.observed.breakEvenAcos).toBeCloseTo(r.unitEconomics.AMAZON_US!.breakEvenAcos, 10);
  });
  it("flags ACOS above break-even", () => {
    const m = metric(evaluate((c) => { c.signals.ppcConversionRate = 0.05; }), "M09_ACQUISITION_COST");
    expect(m.flags.map((f) => f.code)).toContain("ACOS_ABOVE_BREAK_EVEN");
    expect(m.components.headroom).toBe(0);
  });
});

describe("M10 price elasticity", () => {
  it("flags pricing above P90", () => {
    const m = metric(evaluate((c) => { c.markets[0]!.sellingPrice = 49.99; }), "M10_PRICE_ELASTICITY");
    expect(m.flags.map((f) => f.code)).toContain("PRICED_ABOVE_P90");
  });
  it("needs ≥ 3 prices", () => {
    expect(metric(evaluate((c) => { c.signals.competitors = c.signals.competitors.slice(0, 2); }), "M10_PRICE_ELASTICITY").dataComplete).toBe(false);
  });
});

describe("M11 cross-market", () => {
  it("all five markets viable → 1", () => {
    expect(metric(evaluate(), "M11_CROSS_MARKET").score).toBe(1);
  });
  it("blocked EU certification makes EU markets non-viable", () => {
    const m = metric(evaluate((c) => { c.legal.certificationStatus = { EU_FCM: "NOT_FEASIBLE" }; }), "M11_CROSS_MARKET");
    // 4/5 viable (AMAZON_DE blocked) → 0.6 + (0.3/0.5)·0.4 = 0.84
    expect(m.components.viableShare).toBeCloseTo(0.8, 10);
    expect(m.score).toBeCloseTo(0.84, 10);
  });
  it("incomplete fee data is not counted as viable", () => {
    const m = metric(evaluate((c) => { delete c.markets[2]!.fulfillmentFee; }), "M11_CROSS_MARKET");
    expect(m.flags.map((f) => f.code)).toContain("INCOMPLETE_WALMART_US");
  });
});

describe("M12 lead time", () => {
  it("sums manufacturing + transit + receiving and computes reorder point", () => {
    const m = metric(evaluate(), "M12_LEAD_TIME");
    expect(m.observed.totalDays).toBe(20 + 30 + 7);
    // 57 d → 0.6 − (7/20)·0.4 = 0.46
    expect(m.score).toBeCloseTo(0.46, 10);
    const daily = 650 / 30;
    expect(m.observed.reorderPointUnits).toBeGreaterThan(Math.ceil(daily * 57));
  });
  it("≤ 35 days scores 1; > 120 days is a knockout", () => {
    expect(metric(evaluate((c) => { c.sourcing.manufacturingDays = 5; c.sourcing.freight!.transitDays = 20; }), "M12_LEAD_TIME").score).toBe(1);
    const r = evaluate((c) => { c.sourcing.manufacturingDays = 90; });
    expect(r.knockouts.map((k) => k.code)).toContain("LEAD_TIME_EXCESSIVE");
  });
});
