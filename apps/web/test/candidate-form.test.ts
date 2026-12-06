import { describe, expect, it } from "vitest";
import { evaluateCandidate, SILICONE_CONTAINERS } from "@evolvix/gatekeeper";
import { buildCandidateFromForm, type FormValues } from "@/lib/candidate-form";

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

  it("requires the Xray upload (Hunter's data)", () => {
    const r = buildCandidateFromForm(FORM, { ...ctx, derived: {} });
    expect(!r.ok && r.errors.xray).toMatch(/Xray/);
  });

  it("surfaces Gatekeeper schema errors (e.g. return rate > 100 %)", () => {
    const r = buildCandidateFromForm({ ...FORM, returnRate: "140" }, ctx);
    expect(!r.ok && Object.keys(r.errors).some((k) => k.includes("returnRate"))).toBe(true);
  });
});
