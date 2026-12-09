import { describe, expect, it } from "vitest";
import { competitorAlerts, competitorSeries, topCompetitors, type CompetitorRow, type CompetitorSnapshot } from "../src/competitors.js";

const row = (asin: string, revenue: number, o: Partial<CompetitorRow> = {}): CompetitorRow => ({
  asin, title: `T ${asin}`, brand: `B${asin}`, price: 20, bsr: 2000, reviews: 500, monthlySales: Math.round(revenue / 20), monthlyRevenue: revenue, sponsored: false, ...o,
});
const base = [row("A", 60000), row("B", 40000, { price: 25 }), row("C", 20000, { reviews: 600 }), row("D", 10000, { bsr: 4000 }), row("S", 90000, { sponsored: true })];
const before: CompetitorSnapshot = { importId: "imp1", at: "2026-11-01T00:00:00.000Z", rows: base };
const ctx = { nicheName: "Nicho", marketplace: "AMAZON_US" as const, productIds: ["p1", "p2"] };

describe("mejora 5 · vigilancia de competidores", () => {
  it("ranks the organic top by revenue (sponsored rows out)", () => {
    expect(topCompetitors(base, 3).map((r) => `${r.rank}:${r.asin}`)).toEqual(["1:A", "2:B", "3:C"]);
  });

  it("no previous Xray → no alerts (the watch starts with the next export)", () => {
    expect(competitorAlerts(null, before, ctx)).toEqual([]);
  });

  it("detects a new entrant, a price drop, a review surge and a BSR jump, once per active product of the niche", () => {
    const after: CompetitorSnapshot = { importId: "imp2", at: "2026-12-01T00:00:00.000Z", rows: [
      row("A", 60000),
      row("B", 40000, { price: 21.25 }), // -15 %
      row("C", 20000, { reviews: 800 }), // +200 = +33 %
      row("D", 10000, { bsr: 1800 }), // -55 %
      row("N", 15000, { reviews: 90 }), // new: 15k / 145k = 10.3 % of the top
    ] };
    const alerts = competitorAlerts(before, after, ctx);
    const kinds = alerts.filter((a) => a.productId === "p1").map((a) => `${a.kind}:${a.severity}:${a.data.asin}`).sort();
    expect(kinds).toEqual([
      "COMPETITOR_BSR_JUMP:INFO:D", "COMPETITOR_NEW_ENTRANT:WARNING:N", "COMPETITOR_PRICE_DROP:WARNING:B", "COMPETITOR_REVIEW_SURGE:INFO:C",
    ]);
    expect(alerts).toHaveLength(8);
    expect(new Set(alerts.map((a) => a.key)).size).toBe(8); // one key per product
    expect(alerts.every((a) => !a.stateful)).toBe(true);
    expect(alerts.find((a) => a.kind === "COMPETITOR_PRICE_DROP")!.body).toMatch(/25\.00 a 21\.25/);
  });

  it("small moves and minor entrants are noise", () => {
    const after: CompetitorSnapshot = { importId: "imp2", at: "2026-12-01T00:00:00.000Z", rows: [
      row("A", 60000, { price: 18.5 }), // -7.5 %
      row("B", 40000, { price: 25, reviews: 560 }), // +60 reviews
      row("C", 20000, { reviews: 600, bsr: 1500 }), // -25 %
      row("D", 10000, { bsr: 4000 }),
      row("M", 4000), // 4k / 134k = 3 % < 5 %
    ] };
    expect(competitorAlerts(before, after, ctx)).toEqual([]);
  });

  it("builds the series per ASIN, latest top first, entrants with a single point", () => {
    const after: CompetitorSnapshot = { importId: "imp2", at: "2026-12-01T00:00:00.000Z", rows: [row("A", 60000, { price: 19 }), row("N", 30000)] };
    const s = competitorSeries([after, before]);
    expect(s.map((x) => `${x.asin}:${x.inTop}:${x.points.length}`)).toEqual(["A:true:2", "N:true:1", "B:false:1", "C:false:1", "D:false:1"]);
    expect(s[0]!.points.map((p) => p.price)).toEqual([20, 19]);
  });
});
