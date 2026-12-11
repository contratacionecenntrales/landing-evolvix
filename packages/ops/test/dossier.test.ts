import { describe, expect, it } from "vitest";
import { DEFAULT_POLICY, evaluateCandidate, SILICONE_CONTAINERS, type CandidateInput } from "@evolvix/gatekeeper";
import { directorPlan, type DirectorCandidate } from "../src/director.js";
import { nicheDossier, stanceOf, type DossierInput, type XrayRow } from "../src/dossier.js";
import type { BrandProposal } from "../src/winners.js";

const input: CandidateInput = { ...SILICONE_CONTAINERS, sourcing: { ...SILICONE_CONTAINERS.sourcing, moq: 300 } };
const cand: DirectorCandidate = {
  productId: "p1", name: "Contenedores", category: input.product.category, stage: "REVIEW", input,
  totalScore: 80, verdict: "PASS", robustness: 0.9, priceCushion: 0.2, costCushion: 0.3, weakestMetric: null, duplicate: false, topGate: null,
};
const plan = directorPlan({ date: "2026-12-10", budget: { productEur: 6000, ppcCapEur: null, includeLaunchExtras: true }, receivingDays: DEFAULT_POLICY.leadTime.receivingDays, candidates: [cand] });
const result = evaluateCandidate(input, { evaluatedAt: new Date("2026-12-10T08:00:00Z") });
const row = (asin: string, revenue: number, reviews: number, extra: Partial<XrayRow> = {}): XrayRow => ({ asin, title: `Producto ${asin}`, brand: `Marca ${asin}`, price: 20 + revenue / 10_000, monthlySales: Math.round(revenue / 25), monthlyRevenue: revenue, bsr: 100_000 / (revenue / 1000), reviews, rating: 4.3, salesTrend90d: 0.1, ...extra });
const xray: XrayRow[] = [
  row("A1", 60_000, 4000), row("A2", 40_000, 1800), row("A3", 30_000, 900), row("A4", 20_000, 80), row("A5", 15_000, 60),
  row("A6", 10_000, 40), row("SP", 90_000, 10, { sponsored: true }), row("A1", 60_000, 4000),
];
const brand = (codename: string, productId: string, sector: string): BrandProposal => ({
  codename, sector, status: "EN_OBSERVACION", strength: 0.5, avgScore: 79, hero: null, products: [{ productId, name: "x", totalScore: 79, source: "WINNER", subNiche: "contenedores" }],
  subNiches: [{ key: "contenedores", label: "Contenedores", productIds: [productId], products: ["x"] }], priceBand: null, marketplaces: ["AMAZON_US"], positioning: [], gaps: [], missionThemes: [], humanSteps: [], missing: ["Un segundo producto"],
});
const base = (over: Partial<DossierInput> = {}): DossierInput => ({
  plan,
  product: { productId: "p1", name: "Contenedores", category: input.product.category, niche: { projectId: "n1", name: "Nicho" }, asin: "B0C7K2M4QX", images: [{ url: "/sandbox/amazon/B0C7K2M4QX-MAIN.svg", variant: "MAIN" }], imagesSource: "SP-API Catalog" },
  evaluation: { id: "e1", evaluatedAt: "2026-12-10T08:00:00.000Z", totalScore: result.totalScore, verdict: result.verdict, metrics: result.metrics },
  candidate: input,
  xray: { rows: xray, importedAt: "2026-12-08T10:00:00.000Z", fileName: "xray.csv" },
  competitorImages: { A1: "/sandbox/amazon/A1-MAIN.svg", A2: null },
  competitorImagesNote: "SP-API Catalog · AMAZON_US: 1 de 6 con foto",
  brands: { date: "2026-12-10", proposals: [brand("EVX-HOGA", "p1", "Hogar y cocina"), brand("EVX-OTRA", "p9", "Hogar y cocina"), brand("EVX-DEP", "p8", "Deporte")] },
  mode: "SANDBOX",
  ...over,
});

describe("Informe del nicho", () => {
  it("bands each metric for or against", () => {
    expect(stanceOf(0.7)).toBe("A_FAVOR");
    expect(stanceOf(0.69)).toBe("VIGILAR");
    expect(stanceOf(0.39)).toBe("EN_CONTRA");
  });

  it("explains why this niche with the 12 metrics, heaviest first", () => {
    const d = nicheDossier(base());
    expect(d.why.metrics).toHaveLength(12);
    expect(d.why.metrics[0]!.weight).toBe(Math.max(...result.metrics.map((m) => m.weight)));
    expect(d.why.counts.A_FAVOR + d.why.counts.VIGILAR + d.why.counts.EN_CONTRA).toBe(12);
    expect(d.why.summary.at(-1)).toMatch(/métricas a favor/);
    expect(d.title).toBe("Informe del nicho · Contenedores");
  });

  it("reads the market from the organic first page: no sponsored rows, no duplicates", () => {
    const d = nicheDossier(base());
    const m = d.market!;
    expect(m.sellers).toBe(6);
    expect(m.revenueTop).toBe(175_000);
    // top 3 = 60k + 40k + 30k of 175k
    expect(m.top3Share).toBeCloseTo(130 / 175, 4);
    expect(m.newcomers).toBe(3);
    expect(m.medianReviews).toBe(Math.round((900 + 80) / 2));
    expect(d.competitors.map((c) => c.asin)).toEqual(["A1", "A2", "A3", "A4", "A5", "A6"]);
    expect(d.competitors[0]).toMatchObject({ rank: 1, image: "/sandbox/amazon/A1-MAIN.svg", newcomer: false });
    // a photo that was not fetched stays empty: never a stock picture
    expect(d.competitors[1]!.image).toBeNull();
    expect(d.competitors[3]!.newcomer).toBe(true);
    expect(m.readings.join(" ")).toMatch(/Concentrado/);
  });

  it("puts the brands that hold the product first, then its sector's, never another sector's", () => {
    const d = nicheDossier(base());
    expect(d.brands.own.map((b) => b.codename)).toEqual(["EVX-HOGA"]);
    expect(d.brands.note).toMatch(/EVX-HOGA/);
    expect(d.brands.sectorOthers.every((b) => b.sector === d.brands.sector)).toBe(true);
    expect(d.brands.sectorOthers.some((b) => b.codename === "EVX-DEP")).toBe(false);
  });

  it("carries the numbers and the risk control of the plan, and the honest note", () => {
    const d = nicheDossier(base());
    expect(d.numbers!.scenarios.map((s) => s.key)).toEqual(plan.chosen!.scenarios.map((s) => s.key));
    expect(d.numbers!.rigor).toBe(plan.chosen!.rigor);
    expect(d.honesty).toMatch(/Nadie puede garantizar/);
    expect(d.product.imagesSource).toMatch(/SANDBOX/);
  });

  it("says what is missing instead of inventing it", () => {
    const d = nicheDossier(base({ xray: null, evaluation: null, brands: null, competitorImages: {} }));
    expect(d.market).toBeNull();
    expect(d.marketMissing).toMatch(/Xray/);
    expect(d.competitors).toEqual([]);
    expect(d.why.metrics).toEqual([]);
    expect(d.brands.note).toMatch(/aún no ha corrido/);
  });

  it("is deterministic", () => {
    expect(nicheDossier(base())).toEqual(nicheDossier(base()));
  });
});
