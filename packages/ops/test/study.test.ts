import { describe, expect, it } from "vitest";
import { MAGNESIUM_GUMMIES, SILICONE_CONTAINERS } from "@evolvix/gatekeeper";
import type { AmazonMarketView } from "@evolvix/marketplaces";
import { buildMarketStudy, costTemplate, studyMarketInput } from "../src/index.js";
import { DAY2, sandboxOps } from "./helpers.js";

async function studies() {
  const { ops, store, clock } = await sandboxOps();
  clock.now = DAY2;
  const summary = await ops.marketStudy({ trigger: "test" });
  const by = (id: string) => store.studies.find((s) => s.study.productId === id)!.study;
  return { summary, store, by };
}

describe("Cross-market Amazon study (6 marketplaces, SANDBOX recordings)", () => {
  it("studies every product with an ASIN in US, UK, DE, FR, IT and ES — read-only towards the pipeline", async () => {
    const { summary, store, by } = await studies();
    expect(summary).toMatchObject({ status: "SUCCEEDED", products: 4, errors: [], modes: ["SANDBOX"] });
    // Portugal (amazon.es) reuses the ES reading: no extra call. 4 products × 6 catalog calls + offers & fees where listed (6 + 6 + 4 + 2 = 18) × 2
    expect(summary.apiCalls).toBe(24 + 18 * 2);
    expect(store.runs.at(-1)).toMatchObject({ kind: "MARKET_STUDY", status: "SUCCEEDED" });
    expect(store.evaluations.every((e) => e.triggeredBy === "seed")).toBe(true);
    expect(store.alerts).toEqual([]);
    for (const id of ["sbx-silicone-containers", "sbx-neck-fan", "sbx-office-chair", "sbx-magnesium-gummies"]) {
      const s = by(id);
      expect(s.rows.map((r) => r.marketplace)).toEqual(["AMAZON_US", "AMAZON_UK", "AMAZON_DE", "AMAZON_FR", "AMAZON_IT", "AMAZON_ES", "AMAZON_PT"]);
      // Every product has its catalog images (MAIN first)
      expect(s.images.map((i) => i.variant)).toEqual(["MAIN", "PT01"]);
      expect(s.images[0]!.url).toBe(`/sandbox/amazon/${s.asin}-MAIN.svg`);
    }
  });

  it("silicone containers: same-region cost template, real fees at each Buy Box, best marketplace", async () => {
    const { by } = await studies();
    const s = by("sbx-silicone-containers");
    expect(s.rows.map((r) => r.classification)).toEqual(["MARGEN_INSUFICIENTE", "VIABLE", "VIABLE", "VIABLE", "VIABLE", "VIABLE", "VIABLE"]);
    // Portugal: the amazon.es Buy Box and fees, the Portuguese VAT (23 %) → a little less than Spain
    const [es, pt] = s.rows.slice(5);
    expect(pt!.economics).toMatchObject({ sellingPrice: es!.economics!.sellingPrice, referralFee: es!.economics!.referralFee, fulfillmentFee: es!.economics!.fulfillmentFee });
    expect(pt!.economics!.netRevenue).toBeCloseTo(es!.economics!.sellingPrice / 1.23, 10);
    expect(pt!.economics!.netMargin).toBeLessThan(es!.economics!.netMargin);
    const [us, , de, fr] = s.rows;
    // US Buy Box fell to 20.99 on D2 (price war): margin 29.8 % < 30 % floor
    expect(us!.economics!.netMargin).toBeLessThan(0.3);
    expect(us!.reasons[0]).toContain("mínimo 30,0 %");
    // FR: not in the candidate → costs of AMAZON_DE (same region), FR VAT 20 % and FR fees.
    // net revenue = 26.99 / 1.20 = 22.491666…; referral 15 % × 26.99 = 4.0485 → SP-API 4.05; FBA 3.62
    expect(fr!.economics).toMatchObject({ template: "AMAZON_DE", sellingPrice: 26.99, referralFee: 4.05, fulfillmentFee: 3.62, complete: true });
    expect(fr!.economics!.netRevenue).toBeCloseTo(26.99 / 1.2, 10);
    expect(fr!.economics!.landedCost).toBeCloseTo(de!.economics!.landedCost, 10); // same CIF duty basis
    expect(fr!.economics!.roi).toBeCloseTo(fr!.economics!.netProfit / fr!.economics!.landedCost, 12);
    expect(fr!.economics!.assumptions).toContain("Aranceles, devoluciones y almacenaje tomados de AMAZON_DE (misma región)");
    expect(fr!.economics!.feeSources.referral).toMatch(/^SP-API getMyFeesEstimate B0C7K2M4QX .* \(SANDBOX\)$/);
    // USD: 26.99 EUR / 0.92 = 29.336956…
    expect(fr!.priceUsd).toBeCloseTo(26.99 / 0.92, 10);
    expect(s.summary).toMatchObject({ listed: 7, notListed: 0, viable: 6, amazonRetail: 0, gaps: [] });
    const viable = s.rows.filter((r) => r.classification === "VIABLE");
    const maxUsd = Math.max(...viable.map((r) => r.economics!.netProfitUsd));
    expect(s.summary.best).toMatchObject({ marketplace: "AMAZON_FR", netProfitUsd: maxUsd });
  });

  it("not sold, Amazon Retail and missing cost templates are reported, never guessed", async () => {
    const { by } = await studies();
    const chair = by("sbx-office-chair");
    expect(chair.rows.map((r) => r.classification)).toEqual(["MARGEN_INSUFICIENTE", "SIN_PRESENCIA", "SIN_ECONOMIA", "SIN_ECONOMIA", "SIN_PRESENCIA", "SIN_ECONOMIA", "SIN_ECONOMIA"]);
    // only US costs in the candidate → EU marketplaces show market data but no economics
    const de = chair.rows[2]!;
    expect(de).toMatchObject({ presence: "LISTED", price: 189.99, offerCount: 3, bsr: 980 });
    expect(de.economics).toBeUndefined();
    expect(chair.summary.gaps.map((g) => g.marketplace)).toEqual(["AMAZON_DE", "AMAZON_FR", "AMAZON_ES", "AMAZON_PT"]);
    expect(chair.summary.gaps[0]!.reason).toMatch(/región EU/);

    const fan = by("sbx-neck-fan");
    expect(fan.rows.find((r) => r.marketplace === "AMAZON_DE")).toMatchObject({ classification: "AMAZON_RETAIL", amazonRetail: true });
    expect(fan.summary.amazonRetail).toBe(1);

    const gummies = by("sbx-magnesium-gummies");
    expect(gummies.rows.map((r) => r.presence)).toEqual(["LISTED", "LISTED", "NOT_LISTED", "NOT_LISTED", "NOT_LISTED", "NOT_LISTED", "NOT_LISTED"]);
    expect(gummies.rows[0]!.classification).toBe("AMAZON_RETAIL"); // Amazon Retail entered on D2
  });
});

describe("study inputs (pure)", () => {
  const view = (marketplace: AmazonMarketView["marketplace"], fees: AmazonMarketView["fees"]): AmazonMarketView => ({
    marketplace, asin: "B0TEST", presence: "LISTED", mode: "SANDBOX", observation: null, fees, feePrice: 20, errors: [], calls: 3,
  });

  it("never carries another marketplace's VAT override or fees", () => {
    // Gummies DE uses the reduced 7 % VAT for food supplements: it must not leak into FR
    const de = costTemplate(MAGNESIUM_GUMMIES, "AMAZON_FR")!;
    expect(de.marketplace).toBe("AMAZON_DE");
    expect(de.vatRate).toBe(0.07);
    const { input, assumptions } = studyMarketInput(de, view("AMAZON_FR", null), 20);
    expect(input.vatRate).toBeUndefined();
    expect(input.referralRate).toBeUndefined();
    expect(input.fulfillmentFee).toBeUndefined();
    expect(input).toMatchObject({ marketplace: "AMAZON_FR", sellingPrice: 20, dutyRate: de.dutyRate });
    expect(assumptions[1]).toContain("AMAZON_DE");
    // same marketplace keeps its own VAT override
    expect(studyMarketInput(de, view("AMAZON_DE", null), 20).input.vatRate).toBe(0.07);
    expect(costTemplate(SILICONE_CONTAINERS, "AMAZON_IT")!.marketplace).toBe("AMAZON_DE");
    expect(costTemplate(MAGNESIUM_GUMMIES, "AMAZON_UK")).toBeNull();
  });

  it("without an evaluation or with a connector error there is no economics", () => {
    const err: AmazonMarketView = { ...view("AMAZON_US", null), presence: "ERROR", feePrice: null, errors: [{ step: "catalog", message: "SP-API 503 ServiceUnavailable: try later" }] };
    const s = buildMarketStudy({ productId: "p", productName: "P", asin: "B0TEST", views: [view("AMAZON_DE", null), err], candidate: null, evaluationId: null, generatedAt: DAY2 });
    expect(s.rows.map((r) => [r.marketplace, r.classification])).toEqual([["AMAZON_US", "SIN_DATOS"], ["AMAZON_DE", "SIN_ECONOMIA"]]);
    expect(s.rows[0]!.reasons[0]).toContain("503");
    expect(s.rows[1]!.reasons[0]).toMatch(/Sin evaluación/);
    expect(s).toMatchObject({ generatedAt: DAY2.toISOString(), images: [], summary: { best: null, viable: 0 } });
  });
});
