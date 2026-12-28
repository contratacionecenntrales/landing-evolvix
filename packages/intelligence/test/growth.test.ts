import { describe, expect, it } from "vitest";
import { consolidateGrowthLaunch, type GrowthAnalystReport, type GrowthGatekeeperView } from "../src/index.js";

const NOW = new Date("2026-12-07T09:00:00Z");
const gk = (over: Partial<GrowthGatekeeperView> = {}): GrowthGatekeeperView => ({
  evaluationId: "ev1", productName: "Contenedores plegables", verdict: "PASS", totalScore: 78.9, knockouts: [],
  primary: { marketplace: "AMAZON_US", currency: "USD", netMargin: 0.36, roi: 1.4 }, thresholds: { minNetMargin: 0.3, minRoi: 1 },
  sellsOnTikTok: false, inventoryCost: 10000, ...over,
});
const rep = (agent: GrowthAnalystReport["agent"], over: Partial<GrowthAnalystReport> = {}): GrowthAnalystReport => ({
  agent, runId: `run-${agent}`, status: "SUCCEEDED", recommendation: "GO", confidence: 0.8, summary: `${agent} ok.`,
  findings: [{ title: "Dato", severity: "INFO", detail: "x" }], metrics: {}, actions: [], error: null, ...over,
});

describe("Head of Growth & Launch", () => {
  it("listo para lanzar: listing conforme con buena cobertura y PPC con colchón bajo el ACOS de equilibrio", () => {
    const b = consolidateGrowthLaunch(gk(), [
      rep("LISTING", { metrics: { keywordCoverage: 0.8, titleChars: 170 } }),
      // headroom = 0.36 − 0.25 = 0.11 ≥ 0.05; budget share = 2100 / 10000 = 0.21 ≤ 0.5
      rep("MEDIA_BUYER", { metrics: { breakEvenAcos: 0.36, expectedAcos: 0.25, launchBudget: 2100, dailyBudget: 70 } }),
    ], NOW);
    expect(b.recommendation).toBe("GO");
    expect(b.conflicts).toEqual([]);
    expect(b.keyFigures.acosHeadroom).toBeCloseTo(0.11, 10);
    expect(b.keyFigures.budgetShareOfInventory).toBeCloseTo(0.21, 10);
    expect(b.headline).toContain("listo para lanzar · 2/2 analistas");
  });

  it("PPC por encima del equilibrio, cobertura baja, listing con errores, sin colchón TikTok y presupuesto pesado → condiciones", () => {
    const b = consolidateGrowthLaunch(gk({ sellsOnTikTok: true, inventoryCost: 3000 }), [
      rep("LISTING", { recommendation: "REVIEW", summary: "Con errores.", findings: [{ title: "Errores de política", severity: "CRITICAL", detail: "Título de 230 caracteres > 200." }], metrics: { keywordCoverage: 0.4 } }),
      // budget share = 2100 / 3000 = 0.7 > 0.5; affiliate 0.10 < 0.15
      rep("MEDIA_BUYER", { recommendation: "REVIEW", metrics: { breakEvenAcos: 0.22, expectedAcos: 0.3, launchBudget: 2100, maxAffiliateCommission: 0.1 } }),
    ], NOW);
    expect(b.recommendation).toBe("REVIEW");
    expect(b.conflicts.map((c) => c.type)).toEqual(["ACOS_ABOVE_BREAKEVEN", "AFFILIATE_SQUEEZE", "BUDGET_HEAVY", "KEYWORD_GAP", "LISTING_POLICY"]);
    expect(b.conflicts.find((c) => c.type === "LISTING_POLICY")!.positions[0]!.says).toContain("230 caracteres");
    expect(b.conditions.some((c) => c.severity === "CRITICAL")).toBe(true);
  });

  it("colchón de ACOS estrecho solo se marca; sin TikTok no se exige comisión de afiliado", () => {
    const b = consolidateGrowthLaunch(gk(), [rep("MEDIA_BUYER", { metrics: { breakEvenAcos: 0.3, expectedAcos: 0.27 } })], NOW);
    expect(b.conflicts.map((c) => [c.type, c.effect])).toEqual([["ACOS_TIGHT", "FLAGGED"]]);
    expect(b.recommendation).toBe("REVIEW");
    expect(b.notConsulted).toEqual(["LISTING"]);
  });

  it("el knockout del Gatekeeper y el NO_GO del Media Buyer vetan el lanzamiento", () => {
    const b = consolidateGrowthLaunch(gk({ verdict: "REJECT", totalScore: 40, knockouts: ["ROI < 100 %"] }), [
      rep("LISTING"), rep("MEDIA_BUYER", { recommendation: "NO_GO", summary: "Cada pedido PPC pierde dinero." }),
    ], NOW);
    expect(b.recommendation).toBe("NO_GO");
    expect(b.conflicts.filter((c) => c.effect === "VETO").map((c) => c.type)).toEqual(["GATEKEEPER_VETO", "MEDIA_VETO"]);
    expect(b.conflicts[0]!.positions.map((x) => x.agentKey)).toEqual(["GATEKEEPER", "LISTING"]);
  });

  it("un analista que falla deja el plan en revisar y el hash es estable", () => {
    const reports = [rep("LISTING"), rep("MEDIA_BUYER", { status: "FAILED", recommendation: null, error: "sin keywords" })];
    const a = consolidateGrowthLaunch(gk(), reports, NOW);
    expect(a.recommendation).toBe("REVIEW");
    expect(a.conflicts[0]).toMatchObject({ type: "MISSING_ANALYST", effect: "FLAGGED" });
    expect(consolidateGrowthLaunch(gk(), reports, new Date("2027-01-01")).inputHash).toBe(a.inputHash);
  });
});
