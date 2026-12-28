import { describe, expect, it } from "vitest";
import { matchShare, parseSupplierReply, planOutreach, type OutreachFactory, type OutreachProduct } from "../src/outreach.js";

const product: OutreachProduct = {
  productId: "p1", name: "Collapsible Silicone Food Storage Containers (4-pack)", displayName: "Contenedores plegables", source: "Director",
  lotUnits: 936, targetUnitCostUsd: 4.2, dimensionsCm: { length: 20, width: 15, height: 8 }, weightKg: 0.55,
  fixes: ["Leak-proof lids"], certificates: ["FDA food contact (21 CFR)"],
};
const f = (over: Partial<OutreachFactory>): OutreachFactory => ({
  id: "f", platform: "ALIBABA", title: "Collapsible Silicone Food Storage Container Set OEM Wholesale", imageUrl: null, url: "https://www.alibaba.com/product/1.html",
  supplier: "Ningbo Kitchen Co.", supplierYears: 6, verified: true, tradeAssurance: true, rating: 4.8, moq: 500, productionDays: 25,
  customisation: ["OEM"], unitCostUsd: 3.9, score: 0.8, ...over,
});
const now = new Date("2026-12-12T10:00:00Z");

describe("supplier outreach", () => {
  it("matches by shared terms (plural and stop words ignored)", () => {
    // product terms: collapsible, silicone, food, storage, container → the listing has all 5
    expect(matchShare(product.name, "Collapsible Silicone Food Storage Container Set")).toBe(1);
    // bags: silicone, food, storage → 3/5
    expect(matchShare(product.name, "Reusable Silicone Food Storage Bags, 6 Pack")).toBe(0.6);
    expect(matchShare(product.name, "GPS Dog Tracker")).toBe(0);
  });

  it("shortlists trustworthy factories, writes the RFQ and respects the daily cap", () => {
    const factories = [
      f({ id: "a" }),
      f({ id: "b", title: "Reusable Silicone Food Storage Bags 6 Pack", unitCostUsd: 2.1, moq: 1500 }),
      f({ id: "c", verified: false, tradeAssurance: false }),
      f({ id: "d", supplierYears: 1 }),
      f({ id: "e", unitCostUsd: 6 }),
      f({ id: "g", platform: "1688", moq: 1200, unitCostUsd: 3.1 }),
    ];
    const plan = planOutreach({ now, products: [product], factories, aliexpress: [], threads: [], sentToday: 9 });
    const p = plan.products[0]!;
    expect(p.shortlist.map((t) => t.factoryId)).toEqual(["a", "g", "b"]);
    expect(p.excluded.map((e) => e.supplier)).toHaveLength(3);
    expect(p.shortlist[1]!.channel).toBe("SOURCING_AGENT");
    expect(p.shortlist[1]!.message.body).toContain("can you accept 936 pcs as a trial order");
    expect(p.shortlist[0]!.message.body).toContain("20 × 15 × 8 cm, 0.55 kg");
    expect(p.shortlist[0]!.message.body).toContain("Leak-proof lids");
    expect(p.shortlist[2]!.exact).toBe(false);
    // 9 already sent today, cap 10 → one goes, two wait
    expect(plan.actions).toHaveLength(1);
    expect(plan.held).toBe(2);
  });

  it("follows up after 3 days, twice, then closes", () => {
    const base = { now, products: [product], factories: [f({ id: "a" })], aliexpress: [], sentToday: 0 };
    const t = (followUps: number, days: number) => ({ productId: "p1", factoryId: "a", status: (followUps ? "FOLLOWED_UP" : "SENT") as "SENT", followUps, lastSentAt: new Date(now.getTime() - days * 86_400_000).toISOString() });
    expect(planOutreach({ ...base, threads: [t(0, 2)] }).actions).toEqual([]);
    expect(planOutreach({ ...base, threads: [t(0, 3)] }).actions[0]).toMatchObject({ kind: "FOLLOW_UP", followUp: 1 });
    expect(planOutreach({ ...base, threads: [t(2, 3)] }).actions).toEqual([]);
    expect(planOutreach({ ...base, threads: [t(2, 4)] }).actions[0]).toMatchObject({ kind: "CLOSE" });
  });

  it("reads a reply only where the figure has its unit", () => {
    const r = parseSupplierReply("Dear friend, thanks. Our FOB price is US$3.65/pc for 1,000 pcs. MOQ: 500 pcs. Production lead time 25-30 days after deposit. Sample cost USD 45 including logo. We have 10 lines.");
    expect(r).toMatchObject({ unitPriceUsd: 3.65, moq: 500, leadDays: 30, samplePriceUsd: 45 });
    expect(parseSupplierReply("We can do it, please tell us the quantity.")).toMatchObject({ unitPriceUsd: null, moq: null, leadDays: null });
  });
});
