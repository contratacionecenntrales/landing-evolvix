import { describe, expect, it } from "vitest";
import { evaluatePortfolio, SANDBOX_CANDIDATES, type PortfolioEntry } from "@evolvix/gatekeeper";
import { brandArchitecture, dailyTopPicks, sectorOf, WINNERS_POLICY, winnersLines, type BrandProductInput, type WinnersPolicy } from "../src/index.js";

const AT = "2026-12-07T00:00:00.000Z";
const base = evaluatePortfolio([...SANDBOX_CANDIDATES], { evaluatedAt: AT });
const silicone = base.entries.find((e) => e.candidateId === "sbx-silicone-containers")!;
/** A copy of a real entry under another id, name and category, with some fields changed. */
const variant = (id: string, change: (e: PortfolioEntry) => void = () => undefined, from = silicone): PortfolioEntry => {
  const e = structuredClone(from);
  e.candidateId = id; e.name = `Producto ${id}`; e.category = `Categoría ${id}`; e.duplicateOf = null;
  change(e);
  return e;
};

describe("dailyTopPicks (Analista Top 5, pure)", () => {
  it("on the SANDBOX lot only the silicone containers pass every gate: the list is shorter, never padded", () => {
    // gummies: REVIEW (flags) · neck fan and office chair: knockouts · silicone: PASS 78,6, 6/7 scenarios, cushion 18,1 % / 55,3 %, M02 0,503
    const r = dailyTopPicks(base.entries, [], "2026-12-07");
    expect(r.picks.map((p) => p.productId)).toEqual(["sbx-silicone-containers"]);
    expect(r).toMatchObject({ qualified: 1, evaluated: 4, excluded: [{ gate: "Sin PASS del Gatekeeper (knockout, flags o datos)", count: 3 }] });
    expect(r.shortfall).toMatch(/^Solo 1 producto\(s\).*no se rellena/);
    const p = r.picks[0]!;
    expect(p).toMatchObject({ rank: 1, confidence: "MEDIA", totalScore: 78.6, robustness: 0.857, priceCushion: 0.181, competition: 0.503, markets: 5 });
    expect(p.evidence[1]).toBe("Aguanta 6/7 escenarios de estrés (guerra de precios, costes, flete, aranceles, divisa, devoluciones).");
    expect(p.risks.some((x) => x.startsWith("Rompe en: Combinado severo"))).toBe(true);
  });

  it("each excluded product counts against the first gate it fails", () => {
    const entries = [
      variant("low-score", (e) => { e.base.totalScore = 71; }),
      variant("fragile", (e) => { e.robustness = 0.57; }),
      variant("thin", (e) => { e.breakingPoints.maxPriceDrop = 0.1; }),
      variant("crowded", (e) => { e.metricScores.M02_COMPETITION = 0.4; }),
      variant("retail"),
      variant("archived"),
      variant("dup", (e) => { e.duplicateOf = "low-score"; }),
    ];
    const r = dailyTopPicks(entries, [
      { productId: "retail", stage: "REVIEW", openAlerts: ["AMAZON_RETAIL_ENTERED"] },
      { productId: "archived", stage: "ARCHIVED", openAlerts: [] },
    ], "2026-12-07");
    expect(r.picks).toEqual([]);
    expect(Object.fromEntries(r.excluded.map((x) => [x.gate, x.count]))).toEqual({
      "Puntuación por debajo de 72": 1, "Aguanta menos del 71 % de los escenarios de estrés": 1, "Colchón de precio < 12 % o de coste < 20 %": 1,
      "Competencia difícil de batir (M02)": 1, "Alerta abierta: Amazon Retail o precio por debajo": 1, "Descartado o archivado": 1, "Duplicado de otro candidato": 1,
    });
    expect(r.shortfall).toMatch(/^Solo 0 producto/);
    // the per-product screening the delegated CEO reads (F16 · 2026.12.1)
    expect(Object.fromEntries(r.screened!.map((x) => [x.productId, x.gate]))).toMatchObject({
      "low-score": "Puntuación por debajo de 72", thin: "Colchón de precio < 12 % o de coste < 20 %", archived: "Descartado o archivado", dup: "Duplicado de otro candidato",
    });
  });

  it("at most 5, at most 2 per category, the same name only once; high confidence needs score, full robustness and cushion", () => {
    const strong = (id: string, cat: string, score: number) => variant(id, (e) => { e.category = cat; e.base.totalScore = score; e.portfolioScore = score / 100; });
    const entries = [
      strong("a1", "A", 90), strong("a2", "A", 89), strong("a3", "A", 88), // the third of A is skipped
      strong("b1", "B", 80), strong("c1", "C", 79), strong("d1", "D", 78), strong("e1", "E", 77),
      variant("a1-again", (e) => { e.name = "Producto a1"; e.category = "Z"; e.base.totalScore = 75; }), // same product in another niche
      variant("sure", (e) => { e.category = "F"; e.base.totalScore = 85; e.robustness = 1; e.breakingPoints.maxPriceDrop = 0.25; e.portfolioScore = 0.95; }),
    ];
    const r = dailyTopPicks(entries, [], "2026-12-07");
    expect(r.picks.map((p) => p.productId)).toEqual(["sure", "a1", "a2", "b1", "c1"]);
    expect(r.picks.map((p) => p.rank)).toEqual([1, 2, 3, 4, 5]);
    expect(r.picks[0]!.confidence).toBe("ALTA");
    expect(r.picks.slice(1).every((p) => p.confidence === "MEDIA")).toBe(true);
    expect(r.shortfall).toBeNull();
    expect(r.qualified).toBe(8); // the duplicate name does not count as qualified
    expect(r.excluded).toEqual([{ gate: "Duplicado de otro candidato", count: 1 }]);
  });

  it("the gates are policy: stricter thresholds give fewer picks, deterministically", () => {
    const strict: WinnersPolicy = { ...WINNERS_POLICY, gates: { ...WINNERS_POLICY.gates, minCompetition: 0.55 } };
    expect(dailyTopPicks(base.entries, [], "2026-12-07", strict).picks).toEqual([]);
    expect(dailyTopPicks(base.entries, [], "2026-12-07")).toEqual(dailyTopPicks(base.entries, [], "2026-12-07"));
  });
});

describe("learning from real launches (F17·E2)", () => {
  // the SANDBOX calibration: 24 mature launches, margin −5,5 pp, ROI −35,8 pp, price −6,1 % (actual − forecast)
  const learning = { calibrationId: "cal-1", mature: 24, bias: { netMargin: -0.055, roi: -0.358, price: -0.061 }, minNetMargin: 0.3, minRoi: 1 };

  it("a pick must still clear the knockouts with the bias taken off and keep its cushion from the realistic price", () => {
    const r = dailyTopPicks(base.entries, [], "2026-12-07", WINNERS_POLICY, learning);
    expect(r.learning).toMatchObject({ applied: true, mature: 24, haircut: { netMargin: 0.055, roi: 0.358, price: 0.061 } });
    expect(r.learning!.note).toBe("Aprendido de 24 lanzamientos reales: la previsión fue optimista (margen −5,5 pp, ROI −35,8 pp, precio −6 %); cada elegido debe aguantarlo.");
    // silicone: margin 39,3 % − 5,5 = 33,8 % ≥ 30 · ROI 180 % − 35,8 = 144 % ≥ 100 · cushion from 0,939 × price: 1 − 0,819 / 0,939 = 12,8 % ≥ 12
    expect(r.picks.map((p) => p.productId)).toEqual(["sbx-silicone-containers"]);
    expect(r.picks[0]!.evidence.at(-1)).toBe("Aguanta el sesgo de 24 lanzamientos reales: margen 34 %, ROI 144 % y colchón de precio 13 % desde el precio realista.");
    expect(winnersLines(r, [])).toContain(r.learning!.note);
  });

  it("a worse bias rules out what the forecast alone would pick, with its own reason", () => {
    const r = dailyTopPicks(base.entries, [], "2026-12-07", WINNERS_POLICY, { ...learning, bias: { netMargin: -0.1, roi: -0.358, price: -0.061 } });
    expect(r.picks).toEqual([]);
    expect(r.excluded).toContainEqual({ gate: "No aguanta el sesgo de los lanzamientos reales", count: 1 });
  });

  it("never loosens: a prudent forecast or too few launches leave the gates as they are", () => {
    const prudent = dailyTopPicks(base.entries, [], "2026-12-07", WINNERS_POLICY, { ...learning, bias: { netMargin: 0.02, roi: 0.1, price: 0.01 } });
    expect(prudent.learning).toMatchObject({ applied: false, haircut: { netMargin: 0, roi: 0, price: 0 } });
    const few = dailyTopPicks(base.entries, [], "2026-12-07", WINNERS_POLICY, { ...learning, mature: 4, bias: { netMargin: -0.5, roi: -5, price: -0.5 } });
    expect(few.learning).toMatchObject({ applied: false, mature: 4 });
    expect(few.picks.map((p) => p.productId)).toEqual(["sbx-silicone-containers"]);
    expect(dailyTopPicks(base.entries, [], "2026-12-07").learning).toMatchObject({ applied: false, mature: 0 });
  });
});

describe("brandArchitecture (Arquitecto de marcas, pure)", () => {
  const p = (id: string, name: string, category: string, totalScore: number, source: BrandProductInput["source"] = "WINNER", marketplaces = ["AMAZON_US"]): BrandProductInput => ({
    productId: id, name, category, totalScore, sellingPrice: 20 + totalScore / 10, currency: "USD", marketplaces,
    metricScores: { M04_SEASONALITY: 0.9, M02_COMPETITION: 0.5 }, source,
  });

  it("groups by sector and sub-niche; a brand is proposed with ≥ 2 strong products, the rest stays under observation", () => {
    const brands = brandArchitecture([
      p("s1", "Silicone food containers", "Home & Kitchen > Food Storage", 80, "WINNER", ["AMAZON_US", "AMAZON_DE"]),
      p("s2", "Silicone stretch lids", "Home & Kitchen > Kitchen Utensils", 76, "APPROVED"),
      p("s3", "Bamboo cutting board", "Home & Kitchen > Boards", 74, "APPROVED"),
      p("s1", "Silicone food containers", "Home & Kitchen > Food Storage", 80, "APPROVED"), // the same product twice: once
      p("d1", "Dog cooling mat", "Pet Supplies > Dogs", 79),
    ]);
    expect(brands.map((b) => [b.sector, b.status, b.products.length])).toEqual([["Hogar y cocina", "PROPUESTA", 3], ["Mascotas", "EN_OBSERVACION", 1]]);
    const home = brands[0]!;
    expect(home.codename).toMatch(/^EVX-[A-Z]{4}$/);
    expect(home.hero).toMatchObject({ productId: "s1", totalScore: 80 });
    expect(home.subNiches[0]).toMatchObject({ key: "silicone", productIds: ["s1", "s2"] });
    expect(home.gaps).toContain("Sub-nicho «Bamboo» con un solo producto: ampliar con 1-2 variantes o complementos.");
    expect(home.gaps).toContain("Sin presencia evaluada en AMAZON_UK.");
    expect(home.missionThemes[0]).toBe("Investiga el nicho de silicone (hogar y cocina) en USA y Europa");
    expect(home.positioning).toEqual(["estabilidad todo el año"]);
    expect(home.humanSteps).toHaveLength(3);
    expect(home.priceBand).toEqual({ min: 27.4, max: 28, currency: "USD" });
    const pets = brands[1]!;
    expect(pets.missing).toEqual(["1 producto(s) fuerte(s); una marca necesita al menos 2."]);
    expect(pets.humanSteps).toEqual([]);
  });

  it("sectors come from the policy map; an unknown category keeps its own name", () => {
    expect(sectorOf("Pet Supplies > Dogs")).toBe("Mascotas");
    expect(sectorOf("Garden tools")).toBe("Garden tools");
  });

  it("the daily report lines name the picks, the shortfall and the proposed brands", () => {
    const r = dailyTopPicks(base.entries, [], "2026-12-07");
    const brands = brandArchitecture([p("s1", "Silicone food containers", "Home & Kitchen", 80), p("s2", "Silicone lids", "Home & Kitchen", 76)]);
    const lines = winnersLines(r, brands);
    expect(lines[0]).toBe("Top 1 de 2026-12-07 (1 de 4 productos superan todos los filtros):");
    expect(lines[1]).toMatch(/^1\. Collapsible Silicone Food Storage Containers \(4-pack\) — 78\.6\/100 · confianza MEDIA/);
    expect(lines.some((l) => l.startsWith("Marcas propuestas: EVX-"))).toBe(true);
  });
});
