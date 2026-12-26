import { describe, expect, it } from "vitest";
import { HEADS_POLICY, headsLines, headsRound, type HeadsFact } from "../src/heads.js";

const strong: Partial<HeadsFact["metricScores"]> = {
  M01_DEMAND: 0.8, M02_COMPETITION: 0.7, M03_UNIT_ECONOMICS: 0.75, M04_SEASONALITY: 0.9, M05_VIRALITY: 0.5, M06_LOGISTICS: 0.9,
  M07_LEGAL_COMPLIANCE: 0.8, M08_DIFFERENTIATION: 0.6, M09_ACQUISITION_COST: 0.7, M12_LEAD_TIME: 0.7,
};
const fact = (id: string, over: Partial<HeadsFact> = {}): HeadsFact => ({
  productId: id, name: `Producto ${id}`, category: "Home & Kitchen > Storage", stage: "REVIEW", marketplace: "AMAZON_US",
  verdict: "PASS", totalScore: 78, knockouts: [], metricScores: strong, netMargin: 0.36, roi: 1.6,
  robustness: 0.86, priceCushion: 0.14, costCushion: 0.3, duplicate: false, topGate: null, ...over,
});

describe("Mesa de responsables (sí o no cada hora)", () => {
  it("seven heads vote from their own area, each with its reason and the numbers used", () => {
    const r = headsRound([fact("a")], "2026-12-21T10:00:00.000Z");
    const p = r.products[0]!;
    expect(p.heads.map((h) => h.key)).toEqual(HEADS_POLICY.heads.map((h) => h.key));
    expect(p.heads.every((h) => h.vote === "SI" && h.reason.length > 0 && h.evidence.length > 0)).toBe(true);
    expect(p.table).toBe("SI");
    expect(p.yes).toBe(7);
    expect(r.headline).toContain("primera ronda");
  });

  it("a veto head saying no (product, legal or risk) makes the table say no, whatever the rest says", () => {
    const legal = headsRound([fact("a", { knockouts: ["PATENT_RISK_HIGH"], verdict: "REJECT" })], "t").products[0]!;
    expect(legal.heads.find((h) => h.key === "HEAD_LEGAL")!.vote).toBe("NO");
    expect(legal.table).toBe("NO");
    const risk = headsRound([fact("a", { robustness: 0.29 })], "t").products[0]!;
    expect(risk.heads.find((h) => h.key === "PROJECT_DIRECTOR")!.vote).toBe("NO");
    expect(risk.table).toBe("NO");
    expect(risk.tableReason).toContain("Veto de Riesgo");
    // the Director's plan blocks its chosen product → the risk head says no with the blocker
    const planned = headsRound([fact("a", { director: { chosen: true, rigor: "ATENCION", prudence: "BLOQUEA", prudenceHeadline: null, blocker: "la cola pierde 1.500 €" } })], "t").products[0]!;
    expect(planned.heads.find((h) => h.key === "PROJECT_DIRECTOR")!.reason).toContain("1.500 €");
    expect(planned.table).toBe("NO");
  });

  it("non-veto doubts or a REVIEW verdict leave the product in doubt, never a yes", () => {
    const p = headsRound([fact("a", { verdict: "REVIEW", topGate: "Colchón de precio", metricScores: { ...strong, M01_DEMAND: 0.5 } })], "t").products[0]!;
    expect(p.heads.find((h) => h.key === "HEAD_PLATFORM")!.vote).toBe("NO");
    expect(p.heads.find((h) => h.key === "HEAD_MARKET_INTEL")!.vote).toBe("DUDA");
    expect(p.table).toBe("DUDA");
    expect(p.tableReason).toContain("Gatekeeper REVIEW");
    // three non-veto noes → no
    const three = headsRound([fact("a", { topGate: "x", metricScores: { ...strong, M01_DEMAND: 0.1, M06_LOGISTICS: 0.1 } })], "t").products[0]!;
    expect(three.no).toBe(3);
    expect(three.table).toBe("NO");
  });

  it("missing data is a doubt, not a yes", () => {
    const p = headsRound([fact("a", { metricScores: {}, topGate: undefined })], "t").products[0]!;
    expect(p.heads.find((h) => h.key === "HEAD_MARKET_INTEL")!.vote).toBe("DUDA");
    expect(p.heads.find((h) => h.key === "HEAD_PLATFORM")!.reason).toContain("aún no está calculado");
    expect(p.table).toBe("DUDA");
  });

  it("each round records what changed since the previous one; duplicates and closed products are not voted", () => {
    const first = headsRound([fact("a"), fact("b"), fact("dup", { duplicate: true }), fact("old", { stage: "ARCHIVED" })], "t1");
    expect(first.products.map((p) => p.productId)).toEqual(["a", "b"]);
    const second = headsRound([fact("a", { robustness: 0.2 }), fact("b"), fact("c", { totalScore: 70 })], "t2", first);
    expect(second.changes).toEqual([
      { productId: "a", name: "Producto a", from: "SI", to: "NO", reason: expect.stringContaining("Riesgo") },
      { productId: "c", name: "Producto c", from: null, to: "SI", reason: expect.any(String) },
    ]);
    expect(second.products.find((p) => p.productId === "b")!.changedFrom).toBeUndefined();
    expect(second.summary).toEqual({ products: 3, yes: 2, no: 1, doubt: 0 });
    expect(second.byHead.find((h) => h.key === "PROJECT_DIRECTOR")).toMatchObject({ yes: 2, no: 1 });
    expect(headsLines(second).some((l) => l.includes("«Producto a» Sí → No"))).toBe(true);
    // deterministic
    expect(JSON.stringify(headsRound([fact("a")], "t", first))).toBe(JSON.stringify(headsRound([fact("a")], "t", first)));
  });
});
