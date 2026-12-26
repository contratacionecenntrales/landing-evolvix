import { describe, expect, it } from "vitest";
import { evaluateCandidate, SILICONE_CONTAINERS } from "@evolvix/gatekeeper";
import { buildCandidateFromForm, extraMarketplaces, marketField, marketFormValues, type FormValues } from "@/lib/candidate-form";

const c = SILICONE_CONTAINERS;
const derived = { monthlyUnits: c.signals.monthlyUnits, competitors: c.signals.competitors, keywords: c.signals.keywords };

/** The silicone SANDBOX candidate typed into the form (percentages as the user types them). */
const FORM: FormValues = {
  name: c.product.name, category: c.product.category, lengthCm: "20", widthCm: "15", heightCm: "8", weightKg: "0,55",
  attr_foodContact: "on",
  unitCost: "3.1", incoterm: "FOB", originCountry: "cn", moq: "1000", unitsPerShipment: "2000", manufacturingDays: "20",
  prepCostPerUnit: "0.25", freightMode: "SEA_LCL", freightRate: "120", transitDays: "30", fixedCostPerShipment: "1200", insuranceRate: "0.4",
  sellingPrice: "24.99", dutyRate: "3.4", additionalTariffRate: "25", returnRate: "4", unsellableReturnShare: "50",
  avgMonthsInStorage: "2", inboundFeePerUnit: "0.3",
  bsr90dAvg: "1800", bsr365dAvg: "2300", monthlySales12m: c.signals.monthlySales12m.join(", "), ppcConversionRate: "12",
  tiktokTrendGrowth30d: "18", avgEngagementRate: "6.5", demoability3s: "5", patentRisk: "LOW",
  defects: "Tapas que gotean; 32; si; 0.15\nOlor a silicona; 12; sí; 0,05\nGrietas tras lavavajillas; 15; no; 0",
  fxEUR: "0.92", fxGBP: "0.79", fxCNY: "7.2",
};
const ctx = { projectId: "p1", marketplace: "AMAZON_US" as const, derived };

describe("buildCandidateFromForm", () => {
  it("converts percentages to fractions and builds a valid candidate", () => {
    const r = buildCandidateFromForm(FORM, ctx);
    if (!r.ok) throw new Error(JSON.stringify(r.errors));
    const m = r.candidate.markets[0]!;
    expect(m.dutyRate).toBeCloseTo(0.034, 10);
    expect(m.additionalTariffRate).toBeCloseTo(0.25, 10);
    expect(r.candidate.sourcing.freight?.insuranceRate).toBeCloseTo(0.004, 10);
    expect(r.candidate.product.dimensions.weightKg).toBe(0.55); // decimal comma accepted
    expect(r.candidate.sourcing.originCountry).toBe("CN");
    expect(r.candidate.reviews?.defectClusters).toHaveLength(3);
    expect(r.candidate.reviews?.defectClusters[1]).toMatchObject({ solvable: true, fixCostPerUnit: 0.05 });
  });

  it("produces the same Gatekeeper economics and score as the SANDBOX candidate", () => {
    const r = buildCandidateFromForm(FORM, ctx);
    if (!r.ok) throw new Error("invalid");
    const at = "2026-12-06T00:00:00Z";
    // Single-market form vs 5-market sandbox: compare the primary market and every metric but M11.
    const sandboxUs = { ...structuredClone(c), markets: [c.markets[0]!] };
    const a = evaluateCandidate(r.candidate, { evaluatedAt: at });
    const b = evaluateCandidate(sandboxUs, { evaluatedAt: at });
    expect(a.unitEconomics.AMAZON_US!.netProfit).toBeCloseTo(b.unitEconomics.AMAZON_US!.netProfit, 10);
    expect(a.metrics.map((m) => m.score)).toEqual(b.metrics.map((m) => m.score));
  });

  it("DDP needs no freight quote", () => {
    const r = buildCandidateFromForm({ ...FORM, incoterm: "DDP", freightRate: "" }, ctx);
    expect(r.ok && r.candidate.sourcing.ddpTransitDays).toBe(30);
    expect(r.ok && r.candidate.sourcing.freight).toBeUndefined();
  });

  it("omits social signals unless both are provided", () => {
    const r = buildCandidateFromForm({ ...FORM, demoability3s: "" }, ctx);
    expect(r.ok && r.candidate.social).toBeUndefined();
  });

  it("reports field errors", () => {
    const r = buildCandidateFromForm({ ...FORM, unitCost: "", monthlySales12m: "1, 2, 3", defects: "mal formato" }, ctx);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors.unitCost).toBe("Obligatorio");
    expect(r.errors.monthlySales12m).toMatch(/12 valores/);
    expect(r.errors.defects).toMatch(/Línea 1/);
  });

  it("reads Spanish thousands separators in the 12-month series", () => {
    // «10.100» is 10 100 units, not 10,1: a series crossing 1 000 must not mix 980 with 1,2
    const r = buildCandidateFromForm({ ...FORM, monthlySales12m: "980 1.050 1.200 10.100 9.800 9.400 8.700 8.100 7.900 8.300 9.100 1.5" }, ctx);
    expect(r.ok && r.candidate.signals.monthlySales12m).toEqual([980, 1050, 1200, 10100, 9800, 9400, 8700, 8100, 7900, 8300, 9100, 1.5]);
    const bad = buildCandidateFromForm({ ...FORM, monthlySales12m: "1.0.0 2 3 4 5 6 7 8 9 10 11 12" }, ctx);
    expect(!bad.ok && bad.errors.monthlySales12m).toMatch(/12 valores/);
  });

  it("requires the Xray upload (Hunter's data)", () => {
    const r = buildCandidateFromForm(FORM, { ...ctx, derived: {} });
    expect(!r.ok && r.errors.xray).toMatch(/Xray/);
  });

  it("surfaces Gatekeeper schema errors (e.g. return rate > 100 %)", () => {
    const r = buildCandidateFromForm({ ...FORM, returnRate: "140" }, ctx);
    expect(!r.ok && Object.keys(r.errors).some((k) => k.includes("returnRate"))).toBe(true);
  });
});

describe("evaluación multimercado (F13)", () => {
  const FIVE: FormValues = { ...FORM, ...marketFormValues(c.markets, "AMAZON_US") };

  it("the form with the 5 SANDBOX markets reproduces the SANDBOX candidate exactly, M11 included", () => {
    const r = buildCandidateFromForm(FIVE, ctx);
    if (!r.ok) throw new Error(JSON.stringify(r.errors));
    expect(r.candidate.markets.map((m) => m.marketplace).sort()).toEqual(["AMAZON_DE", "AMAZON_UK", "AMAZON_US", "TIKTOK_US", "WALMART_US"]);
    expect(r.candidate.markets[0]!.marketplace).toBe("AMAZON_US"); // the main one first
    const at = "2026-12-06T00:00:00Z";
    const a = evaluateCandidate(r.candidate, { evaluatedAt: at });
    const b = evaluateCandidate(c, { evaluatedAt: at });
    expect(a.totalScore).toBe(b.totalScore);
    expect(a.metrics.map((m) => m.score)).toEqual(b.metrics.map((m) => m.score));
    for (const mp of ["TIKTOK_US", "WALMART_US", "AMAZON_DE", "AMAZON_UK"]) {
      expect(a.unitEconomics[mp]!.netProfit).toBeCloseTo(b.unitEconomics[mp]!.netProfit, 10);
    }
    expect(r.candidate.markets.find((m) => m.marketplace === "TIKTOK_US")).toMatchObject({ affiliateCommissionRate: 0.18, affiliateOrderShare: 0.6 });
  });

  it("customs are inherited only within a region; empty duty with no source in that region is an error", () => {
    const blank = { ...FIVE, [marketField("TIKTOK_US", "dutyRate")]: "", [marketField("TIKTOK_US", "additionalTariffRate")]: "" };
    const r = buildCandidateFromForm(blank, ctx);
    if (!r.ok) throw new Error(JSON.stringify(r.errors));
    expect(r.candidate.markets.find((m) => m.marketplace === "TIKTOK_US")).toMatchObject({ dutyRate: 0.034, additionalTariffRate: 0.25 }); // from Amazon US
    const de = buildCandidateFromForm({ ...FIVE, [marketField("AMAZON_DE", "dutyRate")]: "" }, ctx);
    expect(!de.ok && de.errors[marketField("AMAZON_DE", "dutyRate")]).toMatch(/EU/); // never from the US
    const fr = buildCandidateFromForm({ ...FIVE, [marketField("AMAZON_FR", "on")]: "on", [marketField("AMAZON_FR", "sellingPrice")]: "27.49",
      [marketField("AMAZON_FR", "returnRate")]: "6", [marketField("AMAZON_FR", "unsellableReturnShare")]: "50",
      [marketField("AMAZON_FR", "avgMonthsInStorage")]: "2", [marketField("AMAZON_FR", "fulfillmentFee")]: "4.3" }, ctx);
    if (!fr.ok) throw new Error(JSON.stringify(fr.errors));
    expect(fr.candidate.markets.find((m) => m.marketplace === "AMAZON_FR")).toMatchObject({ dutyRate: 0.065, additionalTariffRate: 0 }); // from DE
  });

  it("an extra market needs its own price, returns, storage and fulfilment; affiliates come in pairs; switched-off blocks are ignored", () => {
    const r = buildCandidateFromForm({ ...FIVE, [marketField("WALMART_US", "fulfillmentFee")]: "", [marketField("AMAZON_UK", "sellingPrice")]: "",
      [marketField("TIKTOK_US", "affiliateOrderShare")]: "" }, ctx);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors[marketField("WALMART_US", "fulfillmentFee")]).toBe("Obligatorio");
    expect(r.errors[marketField("AMAZON_UK", "sellingPrice")]).toBe("Obligatorio");
    expect(r.errors[marketField("TIKTOK_US", "affiliateOrderShare")]).toMatch(/afiliados/);
    const off = buildCandidateFromForm({ ...FIVE, [marketField("AMAZON_UK", "on")]: "", [marketField("AMAZON_UK", "sellingPrice")]: "" }, ctx);
    expect(off.ok && off.candidate.markets.map((m) => m.marketplace)).not.toContain("AMAZON_UK");
  });

  it("the main marketplace is never offered as an extra one; the rest are grouped by region", () => {
    const groups = extraMarketplaces("AMAZON_DE");
    expect(groups.flatMap((g) => g.marketplaces)).not.toContain("AMAZON_DE");
    expect(groups.map((g) => g.marketplaces.length)).toEqual([3, 8, 2]); // US: Amazon, TikTok, Walmart · EU: 5 Amazon (con Portugal) + 4 TikTok − DE · UK: Amazon, TikTok
  });
});

