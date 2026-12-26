import { describe, expect, it } from "vitest";
import { deriveComplianceRequirements } from "../src/compliance/rules.js";
import { NO_ATTRIBUTES } from "../src/sandbox/candidates.js";

const legal = { patentRisk: "NONE" as const, trademarkConflict: false, gatedCategory: false };
const codes = (r: ReturnType<typeof deriveComplianceRequirements>) => r.map((x) => x.code).sort();

describe("compliance rules", () => {
  it("plain product in US has no requirements; EU always needs GPSR + packaging EPR", () => {
    expect(deriveComplianceRequirements(NO_ATTRIBUTES, ["US"], legal)).toEqual([]);
    expect(codes(deriveComplianceRequirements(NO_ATTRIBUTES, ["EU"], legal))).toEqual(["EU_EPR_PACKAGING", "EU_GPSR"]);
  });
  it("wireless electrical lithium device → FCC, UN38.3, CE/RED/RoHS, battery regulation", () => {
    const a = { ...NO_ATTRIBUTES, isElectrical: true, isWireless: true, containsBattery: true, lithiumBattery: true };
    expect(codes(deriveComplianceRequirements(a, ["US", "EU"], legal))).toEqual([
      "EU_BATTERY_REG", "EU_CE_LVD_EMC", "EU_EPR_PACKAGING", "EU_GPSR", "EU_RED", "EU_ROHS_WEEE", "US_FCC", "US_UN38_3",
    ]);
  });
  it("dietary supplement → FDA supplement rules (US) and EU food supplement notification", () => {
    const a = { ...NO_ATTRIBUTES, isDietarySupplement: true };
    const r = codes(deriveComplianceRequirements(a, ["US", "EU"], legal));
    expect(r).toContain("US_FDA_SUPPLEMENT");
    expect(r).toContain("EU_FOOD_SUPPLEMENT");
  });
  it("toy for children → CPSIA, ASTM F963, EN 71, REACH, Prop 65", () => {
    const a = { ...NO_ATTRIBUTES, isToy: true, isChildrenProduct: true };
    const r = codes(deriveComplianceRequirements(a, ["US", "EU"], legal));
    for (const code of ["US_CPSIA_CPC", "US_ASTM_F963", "EU_TOY_SAFETY", "EU_REACH", "US_PROP65"]) expect(r).toContain(code);
  });
  it("carries certification status from legal signals (default FEASIBLE)", () => {
    const a = { ...NO_ATTRIBUTES, foodContact: true };
    const r = deriveComplianceRequirements(a, ["US"], { ...legal, certificationStatus: { US_FDA_FOOD_CONTACT: "OBTAINED" } });
    expect(r[0]!.status).toBe("OBTAINED");
    const r2 = deriveComplianceRequirements(a, ["UK"], legal);
    expect(r2.every((x) => x.status === "FEASIBLE")).toBe(true);
  });
});
