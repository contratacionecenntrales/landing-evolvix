import { describe, expect, it } from "vitest";
import { DEFAULT_POLICY, NECK_FAN, SILICONE_CONTAINERS, type CandidateInput } from "@evolvix/gatekeeper";
import { dataQuality, RIGOR_POLICY, rigorReview, stressCandidate, type PlanMoney } from "../src/rigor.js";
import { directorPlan, type DirectorCandidate } from "../src/director.js";

const MP = "AMAZON_US" as const;
const us = (c: CandidateInput) => c.markets.find((m) => m.marketplace === MP)!;

/** A toy plan: profit = units × (price − cost − duty share) − fixed; enough to exercise the rules without the Director. */
const toy = (fixed: number) => (c: CandidateInput, salesFactor: number): PlanMoney => {
  const m = us(c);
  const unit = m.sellingPrice - c.sourcing.unitCost * 1.5 - m.additionalTariffRate * c.sourcing.unitCost - c.signals.keywords[0]!.cpc / c.signals.ppcConversionRate * 0.1;
  const base = 1000 * unit - fixed;
  return { investmentEur: 6000, scenarios: [{ key: "CONSERVADOR", profitEur: base * 0.7 }, { key: "BASE", profitEur: base }, { key: "OPTIMISTA", profitEur: base * 1.2 }], basePaybackDay: Math.round(150 / salesFactor) };
};
const review = (c: CandidateInput, fixed: number, grid = true) => rigorReview({ candidate: c, marketplace: MP, plan: toy(fixed)(c, 1), replan: toy(fixed), priceBiasKnown: false, grid });

describe("Control de riesgo", () => {
  it("stresses only the drivers asked, in the plan's marketplace", () => {
    const c = SILICONE_CONTAINERS;
    const all = stressCandidate(c, MP, RIGOR_POLICY.drivers.map((d) => d.key));
    expect(us(all.candidate).sellingPrice).toBeCloseTo(us(c).sellingPrice * 0.9, 9);
    expect(us(all.candidate).additionalTariffRate).toBeCloseTo(us(c).additionalTariffRate + 0.1, 9);
    expect(all.candidate.sourcing.unitCost).toBeCloseTo(c.sourcing.unitCost * 1.15, 9);
    expect(all.candidate.sourcing.freight!.ratePerCbm).toBeCloseTo(c.sourcing.freight!.ratePerCbm! * 1.5, 9);
    expect(all.candidate.sourcing.freight!.fixedCostPerShipment).toBeCloseTo(c.sourcing.freight!.fixedCostPerShipment * 1.5, 9);
    expect(all.candidate.signals.keywords[0]!.cpc).toBeCloseTo(c.signals.keywords[0]!.cpc * 1.3, 9);
    expect(all.candidate.signals.ppcConversionRate).toBeCloseTo(c.signals.ppcConversionRate * 0.75, 9);
    expect(all.salesFactor).toBe(0.7);
    // other marketplaces untouched; the original never mutated
    const de = (x: CandidateInput) => x.markets.find((m) => m.marketplace === "AMAZON_DE")!;
    expect(de(all.candidate).sellingPrice).toBe(de(c).sellingPrice);
    const one = stressCandidate(c, MP, ["PRICE"]);
    expect(one.candidate.sourcing).toBe(c.sourcing);
    expect(one.salesFactor).toBe(1);
  });

  it("grades the data that drives the money and says how to improve it", () => {
    const d = dataQuality({ candidate: SILICONE_CONTAINERS, marketplace: MP, priceBiasKnown: false, supplierQuotes: 0 });
    const lvl = (k: string) => d.items.find((x) => x.key === k)!;
    expect(d.items).toHaveLength(9);
    expect(lvl("DUTY").level).toBe("DECLARADO");
    expect(lvl("BIAS").level).toBe("REFERENCIA");
    expect(lvl("COST").level).toBe("DECLARADO");
    expect(lvl("COST").improve).toMatch(/2 cotizaciones/);
    const better = dataQuality({ candidate: SILICONE_CONTAINERS, marketplace: MP, priceBiasKnown: true, supplierQuotes: 3 });
    expect(better.items.find((x) => x.key === "COST")!).toMatchObject({ level: "MEDIDO", improve: null });
    expect(better.score).toBeGreaterThan(d.score);
  });

  it("blocks when a single adverse driver makes the base lose money", () => {
    // unit margin ≈ 24.99 − 1.5·cost …: a fixed cost that leaves little room
    const base = toy(0)(SILICONE_CONTAINERS, 1).scenarios[1]!.profitEur;
    const r = review(SILICONE_CONTAINERS, base - 1500, false);
    expect(r.status).toBe("BLOQUEA");
    expect(r.drivers[0]!.key).toBe("PRICE");
    expect(r.drivers[0]!.breaksBase).toBe(true);
    expect(r.blockers.join(" ")).toMatch(/Precio de venta −10 %/);
    expect(r.headline).toMatch(/bloquea/);
  });

  it("passes a plan with a wide cushion, counts every combination and keeps the tornado sorted", () => {
    const r = review(SILICONE_CONTAINERS, 0);
    expect(r.grid).toEqual({ combos: 128, profitable: 128, share: 1 });
    expect(r.blockers).toEqual([]);
    expect(r.worstCase.lossShare).toBe(0);
    for (let i = 1; i < r.drivers.length; i++) expect(r.drivers[i]!.deltaEur).toBeGreaterThanOrEqual(r.drivers[i - 1]!.deltaEur);
    // slower sales move the cash, not the toy's profit
    expect(r.drivers.find((d) => d.key === "SALES")!.note).toMatch(/Recupera la caja el día 214/);
    expect(r.range.highEur).toBeGreaterThan(r.baseProfitEur);
  });

  it("an unplannable stress counts as losing everything invested", () => {
    const replan = (c: CandidateInput, f: number) => { if (us(c).sellingPrice < us(SILICONE_CONTAINERS).sellingPrice) throw new Error("pierde en cada unidad"); return toy(0)(c, f); };
    const r = rigorReview({ candidate: SILICONE_CONTAINERS, marketplace: MP, plan: toy(0)(SILICONE_CONTAINERS, 1), replan, priceBiasKnown: false, grid: false });
    const price = r.drivers.find((d) => d.key === "PRICE")!;
    expect(price.baseProfitEur).toBe(-6000);
    expect(price.note).toMatch(/pierde en cada unidad/);
    expect(r.worstCase.lossShare).toBe(1);
    expect(r.status).toBe("BLOQUEA");
  });

  it("is deterministic", () => {
    expect(review(SILICONE_CONTAINERS, 2000)).toEqual(review(SILICONE_CONTAINERS, 2000));
  });

  it("the Director never puts the money in a product the risk control blocks", () => {
    const c = (id: string, input: CandidateInput): DirectorCandidate => ({
      productId: id, name: id, category: input.product.category, stage: "REVIEW", input: { ...input, sourcing: { ...input.sourcing, moq: 300 } },
      totalScore: 80, verdict: "PASS", robustness: 0.9, priceCushion: 0.2, costCushion: 0.3, weakestMetric: null, duplicate: false, topGate: null,
    });
    const inp = (cs: DirectorCandidate[]) => ({ date: "2026-12-10", budget: { productEur: 6000, ppcCapEur: null, includeLaunchExtras: true }, receivingDays: DEFAULT_POLICY.leadTime.receivingDays, candidates: cs });
    const p = directorPlan(inp([c("fan", NECK_FAN), c("box", SILICONE_CONTAINERS)]));
    expect(p.chosen?.productId).toBe("box");
    expect(p.chosen!.rigor!.grid!.combos).toBe(128);
    expect(p.chosen!.rigor!.status).not.toBe("BLOQUEA");
    expect(p.alternatives[0]).toMatchObject({ productId: "fan", reason: expect.stringMatching(/control de riesgo/) });
    const only = directorPlan(inp([c("fan", NECK_FAN)]));
    expect(only.status).toBe("ESPERAR");
    expect(only.headline).toMatch(/control de riesgo bloquea/);
  });
});
