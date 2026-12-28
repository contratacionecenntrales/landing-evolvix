import { describe, expect, it } from "vitest";
import type { Opportunity } from "@evolvix/intelligence";
import { buildKanban } from "@/lib/kanban";

const opp = (key: string, score: number, over: Partial<Opportunity> = {}): Opportunity => ({
  key, name: key, score, components: { viral: null, ads: null, sourcing: null, arbitrage: null, margin: null }, coverage: 1, confidence: "HIGH",
  evidence: { tiktok: [], ads: [], factory: [], presence: [] }, margins: [], compliance: [], attributes: [], conflicts: [], reasons: [], ...over,
});

describe("Kanban del Command Center", () => {
  it("coloca cada tarjeta en la columna de la decisión del CEO o, si no hay, en la de la propuesta de Jarvis", () => {
    const cards = buildKanban([
      { missionId: "m", opportunity: opp("brush", 0.91, { tiktok: { markets: ["US"], dailySales: 1472.4, growth7d: 0.9, creators: 1, commissionRate: 0.2, engagementRate: 0.1, price: 15, currency: "USD", hooks: {}, euDailySales: 0 } }),
        proposal: { opportunityKey: "brush", name: "brush", action: "VALIDATE", score: 0.91, reason: "r" }, decision: null },
      { missionId: "m", opportunity: opp("gps", 0.36), proposal: { opportunityKey: "gps", name: "gps", action: "DISCARD", score: 0.36, reason: "r" },
        decision: { action: "MORE_DATA", decidedAt: "2026-12-06T10:00:00Z", project: null } },
      { missionId: "m", opportunity: opp("mat", 0.56), proposal: null, decision: null },
    ], [
      { product: { productId: "p1", name: "Contenedores", latest: { evaluationId: "e1", verdict: "PASS", totalScore: 78.6 } }, proposal: { type: "HOLD", rationale: "x", runId: "r1" } },
      { product: { productId: "p2", name: "Silla", latest: { evaluationId: "e2", verdict: "REJECT", totalScore: 40 } }, proposal: { type: "REJECT", rationale: "y", runId: "r2" } },
      { product: { productId: "p3", name: "Sin evaluar", latest: null }, proposal: null },
    ]);
    // undecided first (by score: brush 91, p1 78.6, mat 56, p2 40), then the decided gps card
    expect(cards.map((c) => [c.id, c.column])).toEqual([
      ["opp:brush", "APPROVE"], ["prod:p1", "MORE_DATA"], ["opp:mat", "MORE_DATA"], ["prod:p2", "DISCARD"], ["opp:gps", "MORE_DATA"],
    ]);
    const brush = cards[0]!;
    expect(brush.kind === "opportunity" && brush.signals).toEqual(["TikTok 1472/día"]);
  });
});
