import { computeUnitEconomics, SILICONE_CONTAINERS } from "@evolvix/gatekeeper";
import { describe, expect, it } from "vitest";
import { runTool, tools } from "../src/index.js";
import { bareEnv, silEnv } from "./helpers.js";

const { unitEconomicsTool, priceSensitivityTool, fxStressTool, cashFlowTool, affiliatesTool, supplierQuotesTool, scenarioEconomics } = tools;

describe("calculate_unit_economics", () => {
  it("is exactly the Gatekeeper P&L (no re-implementation)", () => {
    const env = bareEnv();
    const out = unitEconomicsTool.run({}, env);
    const c = SILICONE_CONTAINERS;
    const ref = computeUnitEconomics(c.product, c.sourcing, c.markets[0]!, c.fx);
    // Hand-verified in gatekeeper/test/finance.test.ts: 9.827844 → 9.83.
    expect(out.netProfit).toBe(9.83);
    expect(out.netMargin).toBeCloseTo(ref.netMargin, 4);
    expect(out.passesMarginKnockout).toBe(true);
    expect(out.passesRoiKnockout).toBe(true);
  });

  it("applies price / cost scenarios without mutating the candidate", () => {
    const env = bareEnv();
    const cheap = unitEconomicsTool.run({ sellingPrice: 17.99 }, env);
    expect(cheap.grossPrice).toBe(17.99);
    expect(cheap.netMargin).toBeLessThan(0.3);
    expect(SILICONE_CONTAINERS.markets[0]!.sellingPrice).toBe(24.99);
  });

  it("reports an unknown marketplace as a tool error", () => {
    const r = runTool("calculate_unit_economics", { marketplace: "AMAZON_FR" }, bareEnv());
    expect(r.error).toMatch(/no tiene datos económicos para AMAZON_FR/);
  });
});

describe("price_sensitivity", () => {
  it("finds the exact cent where profit turns non-negative and knockouts pass", () => {
    const env = bareEnv();
    const out = priceSensitivityTool.run({ minPrice: 18, maxPrice: 30, steps: 7 }, env);
    expect(out.rows).toHaveLength(7);
    expect(out.rows[0]!.price).toBe(18);
    expect(out.rows[6]!.price).toBe(30);
    const at = (p: number) => scenarioEconomics(SILICONE_CONTAINERS, { sellingPrice: p });
    const be = out.breakEvenPrice!;
    expect(at(be).netProfit).toBeGreaterThanOrEqual(0);
    expect(at(be - 0.01).netProfit).toBeLessThan(0);
    const ko = out.minPriceForKnockouts!;
    expect(at(ko).netMargin).toBeGreaterThanOrEqual(0.3);
    expect(at(ko).roi).toBeGreaterThanOrEqual(1);
    const below = at(ko - 0.01);
    expect(below.netMargin < 0.3 || below.roi < 1).toBe(true);
  });

  it("rejects an inverted range", () => {
    expect(runTool("price_sensitivity", { minPrice: 30, maxPrice: 20 }, bareEnv()).error).toMatch(/mayor que minPrice/);
  });
});

describe("fx_stress_test", () => {
  it("USD appreciation erodes EUR margins; the tolerance is the last 0.1 % step above the minimum", () => {
    const env = bareEnv();
    const out = fxStressTool.run({ marketplace: "AMAZON_DE", usdShocksPct: [0, 10, 60] }, env);
    expect(out.exposed).toBe(true);
    const [zero, ten, sixty] = out.rows;
    expect(zero!.netMargin).toBe(out.baseNetMargin);
    expect(ten!.netMargin).toBeLessThan(zero!.netMargin);
    expect(sixty!.erodesBelowKnockout).toBe(true);
    const tol = out.maxUsdAppreciationPct!;
    const m = (pct: number) => scenarioEconomics(SILICONE_CONTAINERS, { marketplace: "AMAZON_DE", fxMultiplier: 1 + pct / 100 }).netMargin;
    expect(m(tol)).toBeGreaterThanOrEqual(0.3);
    expect(m(tol + 0.1)).toBeLessThan(0.3);
  });

  it("a USD-cost, USD-revenue market has no FX exposure", () => {
    const out = fxStressTool.run({ usdShocksPct: [10] }, bareEnv());
    expect(out.exposed).toBe(false);
    expect(out.maxUsdAppreciationPct).toBeNull();
    expect(out.rows[0]!.marginDeltaPts).toBe(0);
  });
});

describe("batch_cash_flow", () => {
  it("matches the hand-computed timeline for the silicone containers lot", () => {
    const out = cashFlowTool.run({}, bareEnv());
    // 2000 uds; FOB 3.10; prep 0.25; mfg 20 d; LCL 30 d; receiving 7 d; Amazon payout lag 14 d.
    // Deposit 30 %: 0.3 × 3.10 × 2000 = 1 860.00 (day 0)
    // Balance + prep: (0.7 × 3.10 + 0.25) × 2000 = 4 840.00 (day 20)
    // Arrival day 50, on sale day 57, first payout day 71.
    // Daily sales: 650 / 30 × 0.5 = 10.8333 uds; cash per unit sold = profit 9.8278 + landed 5.4519 = 15.28.
    expect(out.events.find((e) => e.concept.startsWith("Depósito"))).toMatchObject({ day: 0, amount: -1860 });
    expect(out.events.find((e) => e.concept.startsWith("Saldo"))).toMatchObject({ day: 20, amount: -4840 });
    expect(out.timeline).toMatchObject({ shipped: 20, arrival: 50, onSale: 57 });
    expect(out.events.find((e) => e.concept.startsWith("Primera liquidación"))!.day).toBe(71);
    expect(out.dailySalesUnits).toBe(10.83);
    expect(out.cashPerUnitSold).toBe(15.28);
    // Peak = all outflows before the first payout = landed total × units = 5.45182 × 2000.
    expect(out.peakCashNeed).toBe(10904.36);
    expect(out.peakDay).toBe(50);
    // 10 904.36 / (10.8333 × 15.2797) = 65.88 → 66 payout days: 71 + 65 = day 136.
    expect(out.cashBreakEvenDay).toBe(136);
    // ceil(2000 / 10.8333) = 185 selling days.
    expect(out.timeline.sellThroughDays).toBe(185);
    // Lot profit = units × net profit (US: no import VAT).
    expect(out.batchProfit).toBeCloseTo(2000 * 9.827844, 1);
  });

  it("EU lots pay import VAT at arrival and recover it later (cash, not margin)", () => {
    const out = cashFlowTool.run({ marketplace: "AMAZON_DE" }, bareEnv());
    const paid = out.events.find((e) => e.concept.startsWith("IVA de importación"))!;
    const back = out.events.find((e) => e.concept.startsWith("Recuperación"))!;
    expect(paid.amount).toBeLessThan(0);
    expect(back.amount).toBe(-paid.amount);
    expect(back.day - paid.day).toBe(60);
  });
});

describe("plan_tiktok_affiliates", () => {
  it("the max commission keeps the minimum margin and the next 0.5 pt breaks it", () => {
    const out = affiliatesTool.run({ marketplace: "TIKTOK_US", affiliateOrderShare: 0.6 }, bareEnv());
    const max = out.maxCommissionAtShare!;
    const m = (rate: number) => scenarioEconomics(SILICONE_CONTAINERS, { marketplace: "TIKTOK_US", market: { affiliateCommissionRate: rate, affiliateOrderShare: 0.6 } }).netMargin;
    expect(m(max)).toBeGreaterThanOrEqual(0.3);
    expect(m(max + 0.005)).toBeLessThan(0.3);
    expect(out.maxCommissionAllOrdersAffiliate!).toBeLessThan(max);
    expect(out.rows.map((r) => r.commissionRate)).toEqual([0.1, 0.15, 0.2, 0.25]);
  });
});

describe("compare_supplier_quotes", () => {
  it("ranks by ROI, prices DDP as an all-in landed cost and flags MOQ above the shipment", async () => {
    const out = supplierQuotesTool.run({}, await silEnv());
    expect(out.ranking.map((r) => r.supplier)).toEqual(["Shenzhen SiliTech", "Ningbo HomeWare Co.", "Xiamen PackPro (DDP)"]);
    const ddp = out.ranking.find((r) => r.incoterm === "DDP")!;
    // DDP: 4.95 + prep 0.25 + inbound 0.30 = 5.50; lead time 18 + 32 + 7 = 57 d.
    expect(ddp.landedCost).toBe(5.5);
    expect(ddp.leadTimeDays).toBe(57);
    const sili = out.ranking[0]!;
    expect(sili.warnings.join(" ")).toMatch(/MOQ 3000 > unidades por envío 2000/);
    expect(sili.moqCashUsd).toBe(8550);
    expect(out.fastest).toBe("Ningbo HomeWare Co.");
  });

  it("fails clearly without quotes", () => {
    expect(runTool("compare_supplier_quotes", {}, bareEnv()).error).toMatch(/No hay cotizaciones/);
  });
});
