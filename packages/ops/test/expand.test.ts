import { describe, expect, it } from "vitest";
import { evaluateCandidate, MAGNESIUM_GUMMIES, NECK_FAN, OFFICE_CHAIR, SILICONE_CONTAINERS } from "@evolvix/gatekeeper";
import { expandCandidate, expansionOption, expansionTargets } from "../src/index.js";
import { DAY2, sandboxOps } from "./helpers.js";

async function studies() {
  const { ops, store, clock } = await sandboxOps();
  clock.now = DAY2;
  await ops.marketStudy({ trigger: "test" });
  return (id: string) => store.studies.find((s) => s.study.productId === id)!.study;
}

describe("Llevar un producto a otro país (solo con datos medidos)", () => {
  it("silicone containers → Amazon ES with the study's Buy Box and SP-API fees and the EU import costs of DE", async () => {
    const by = await studies();
    const study = by("sbx-silicone-containers");
    const es = expansionOption(SILICONE_CONTAINERS, study, "AMAZON_ES", DAY2);
    expect(es.status).toBe("READY");
    const row = study.rows.find((r) => r.marketplace === "AMAZON_ES")!;
    // referral rate = SP-API referral fee / price at which it was quoted; FBA = SP-API
    expect(es.market).toMatchObject({ marketplace: "AMAZON_ES", sellingPrice: row.economics!.sellingPrice, fulfillmentFee: row.fees!.fulfillmentFee, dutyRate: 0.065 });
    expect(es.market!.referralRate).toBeCloseTo(row.fees!.referralFee / row.fees!.price, 12);
    expect(es.market!.vatRate).toBeUndefined(); // VAT of Spain from the profile, never DE's
    expect(es.assumptions.join(" ")).toContain("AMAZON_DE (misma región)");

    // the Gatekeeper on the expanded candidate gives exactly the study's economics for Spain
    const next = expandCandidate(SILICONE_CONTAINERS, [es.market!]);
    expect(next.markets.map((m) => m.marketplace)).toEqual([...SILICONE_CONTAINERS.markets.map((m) => m.marketplace), "AMAZON_ES"]);
    const r = evaluateCandidate(next, { evaluatedAt: DAY2 });
    expect(r.unitEconomics.AMAZON_ES!.netMargin).toBeCloseTo(row.economics!.netMargin, 10);
    expect(r.unitEconomics.AMAZON_ES!.roi).toBeCloseTo(row.economics!.roi, 10);
    // idempotent
    expect(expansionOption(next, study, "AMAZON_ES", DAY2).status).toBe("ALREADY");
    expect(expandCandidate(next, [es.market!])).toBe(next);
  });

  it("never guesses: Amazon Retail, not sold there, no regional tariff, unprofitable, no or old study", async () => {
    const by = await studies();
    expect(expansionOption(NECK_FAN, by("sbx-neck-fan"), "AMAZON_DE", DAY2).status).toBe("ALREADY");
    expect(expansionOption(NECK_FAN, by("sbx-neck-fan"), "AMAZON_ES", DAY2)).toMatchObject({ status: "NOT_PROFITABLE" });
    const chair = expansionOption(OFFICE_CHAIR, by("sbx-office-chair"), "AMAZON_DE", DAY2);
    expect(chair).toMatchObject({ status: "NO_TEMPLATE" });
    expect(chair.reason).toMatch(/arancel/);
    expect(expansionOption(MAGNESIUM_GUMMIES, by("sbx-magnesium-gummies"), "AMAZON_FR", DAY2).status).toBe("NOT_LISTED");
    expect(expansionOption(SILICONE_CONTAINERS, null, "AMAZON_ES", DAY2).status).toBe("NO_STUDY");
    const later = new Date(DAY2.getTime() + 40 * 86_400_000);
    expect(expansionOption(SILICONE_CONTAINERS, by("sbx-silicone-containers"), "AMAZON_ES", later).status).toBe("STALE_STUDY");
    const retail = { ...by("sbx-neck-fan") };
    expect(expansionOption({ ...NECK_FAN, markets: NECK_FAN.markets.filter((m) => m.marketplace !== "AMAZON_DE").concat([{ ...NECK_FAN.markets[1]!, marketplace: "AMAZON_FR" }]) }, retail, "AMAZON_DE", DAY2).status).toBe("AMAZON_RETAIL");
    expect(expansionTargets("EU")).toEqual(["AMAZON_DE", "AMAZON_FR", "AMAZON_IT", "AMAZON_ES", "AMAZON_PT"]);
    expect(expansionTargets("PT")).toEqual(["AMAZON_PT"]);
    expect(expansionTargets("GLOBAL")).toContain("AMAZON_US");
  });
});
