import { describe, expect, it } from "vitest";
import { consolidateProductSupply, type SupplyAnalystReport, type SupplyGatekeeperView } from "../src/index.js";

const NOW = new Date("2026-12-06T09:00:00Z");
const gk = (over: Partial<SupplyGatekeeperView> = {}): SupplyGatekeeperView => ({
  evaluationId: "ev1", productName: "Contenedores plegables", verdict: "PASS", totalScore: 78.9, knockouts: [],
  primary: { marketplace: "AMAZON_US", currency: "USD", netMargin: 0.36, roi: 1.4 }, thresholds: { minNetMargin: 0.3, minRoi: 1 }, ...over,
});
const rep = (agent: SupplyAnalystReport["agent"], over: Partial<SupplyAnalystReport> = {}): SupplyAnalystReport => ({
  agent, runId: `run-${agent}`, status: "SUCCEEDED", recommendation: "GO", confidence: 0.8, summary: `${agent} ok.`,
  findings: [{ title: "Dato", severity: "INFO", detail: "x" }], metrics: {}, actions: [], error: null, ...over,
});

describe("Head of Product & Supply Chain", () => {
  it("GO cuando el Gatekeeper pasa y los tres analistas dan luz verde con cifras coherentes", () => {
    const b = consolidateProductSupply(gk(), [
      rep("SOURCING", { metrics: { netMargin: 0.35, landedCost: 4.1, bestQuoteLeadTimeDays: 30 } }),
      rep("CFO", { metrics: { netMargin: 0.36, roi: 1.38, peakCashNeed: 12000, maxUsdAppreciationPct: 12 } }),
      rep("COMPLIANCE", { recommendation: "INFO", metrics: { blocking: 0 } }),
    ], NOW);
    expect(b.recommendation).toBe("GO");
    expect(b.conflicts).toEqual([]);
    // conservative figures: min margin 0.35 (Sourcing), min ROI 1.38 (CFO)
    expect(b.keyFigures).toMatchObject({ netMargin: 0.35, roi: 1.38, landedCost: 4.1, peakCashNeed: 12000, leadTimeDays: 30, blockingRequirements: 0, maxUsdAppreciationPct: 12 });
    expect(b.headline).toContain("3/3 analistas");
  });

  it("el veto de Compliance prevalece sobre el GO del CFO y queda registrado el debate", () => {
    const b = consolidateProductSupply(gk(), [
      rep("CFO", { metrics: { netMargin: 0.36 } }),
      rep("COMPLIANCE", { recommendation: "NO_GO", summary: "Falta el ensayo FDA de contacto alimentario.", findings: [{ title: "FDA", severity: "CRITICAL", detail: "sin ensayo" }], metrics: { blocking: 1 } }),
    ], NOW);
    expect(b.recommendation).toBe("NO_GO");
    const veto = b.conflicts.find((c) => c.type === "COMPLIANCE_VETO")!;
    expect(veto.effect).toBe("VETO");
    expect(veto.positions.map((x) => x.agentKey)).toEqual(["COMPLIANCE", "CFO"]);
    expect(b.notConsulted).toEqual(["SOURCING"]);
    expect(b.conditions.some((c) => c.severity === "CRITICAL" && c.text.startsWith("FDA"))).toBe(true);
  });

  it("el knockout del Gatekeeper veta aunque los analistas digan GO", () => {
    const b = consolidateProductSupply(gk({ verdict: "REJECT", totalScore: 41, knockouts: ["margen < 30 %"] }), [rep("CFO")], NOW);
    expect(b.recommendation).toBe("NO_GO");
    expect(b.conflicts[0]).toMatchObject({ type: "GATEKEEPER_VETO", effect: "VETO" });
  });

  it("márgenes que no cuadran, plazo largo y divisa frágil → revisar con condiciones", () => {
    // Gatekeeper 0.36 vs Sourcing 0.28: gap 0.08 > 0.03 → MISMATCH; 0.28 < 0.30 → BELOW_MIN
    const b = consolidateProductSupply(gk(), [
      rep("SOURCING", { metrics: { netMargin: 0.28, bestQuoteLeadTimeDays: 60 } }),
      rep("CFO", { metrics: { netMargin: 0.36, maxUsdAppreciationPct: 3 } }),
    ], NOW);
    expect(b.recommendation).toBe("REVIEW");
    expect(b.conflicts.map((c) => c.type)).toEqual(["MARGIN_MISMATCH", "MARGIN_BELOW_MIN", "LEAD_TIME", "FX_FRAGILE"]);
    expect(b.keyFigures.netMargin).toBe(0.28);
  });

  it("un analista que falla deja la consolidación en revisar", () => {
    const b = consolidateProductSupply(gk(), [rep("CFO"), rep("SOURCING", { status: "FAILED", recommendation: null, error: "timeout" })], NOW);
    expect(b.recommendation).toBe("REVIEW");
    expect(b.conflicts.map((c) => c.type)).toEqual(["MISSING_ANALYST"]);
  });

  it("es determinista", () => {
    const input = [rep("CFO", { metrics: { netMargin: 0.33 } })];
    expect(consolidateProductSupply(gk(), input, NOW)).toEqual(consolidateProductSupply(gk(), input, NOW));
  });
});
