import { describe, expect, it } from "vitest";
import { computeUnitEconomics, DEFAULT_POLICY, MAGNESIUM_GUMMIES, NECK_FAN, OFFICE_CHAIR, SILICONE_CONTAINERS, type CandidateInput } from "@evolvix/gatekeeper";
import { addDays, DIRECTOR_POLICY, directorLines, directorPlan, lotForBudget, planProject, type DirectorCandidate, type DirectorInput } from "../src/director.js";

const cand = (id: string, input: CandidateInput, over: Partial<DirectorCandidate> = {}): DirectorCandidate => ({
  productId: id, name: input.product.name, category: input.product.category, stage: "REVIEW", input,
  totalScore: 78, verdict: "PASS", robustness: 0.86, priceCushion: 0.14, costCushion: 0.3, weakestMetric: "M04_SEASONALITY",
  duplicate: false, topGate: null, ...over,
});
const input = (candidates: DirectorCandidate[], over: Partial<DirectorInput> = {}): DirectorInput => ({
  date: "2026-12-10", budget: { productEur: 6000, ppcCapEur: null, includeLaunchExtras: true },
  receivingDays: DEFAULT_POLICY.leadTime.receivingDays, candidates, ...over,
});
// MOQ that fits the budget, so the containers can be planned without conditions
const containers = { ...SILICONE_CONTAINERS, sourcing: { ...SILICONE_CONTAINERS.sourcing, moq: 500 } };

describe("Director de Proyecto", () => {
  it("sells in the USA: Amazon US economics and a USPTO trademark, whatever the candidate's primary marketplace", () => {
    expect(DIRECTOR_POLICY.targetMarketplace).toBe("AMAZON_US");
    // the same containers evaluated with Amazon DE as primary: the plan still uses Amazon US
    const de = { ...containers, primaryMarketplace: "AMAZON_DE" as const };
    const p = planProject(cand("de", de), input([]));
    expect(p.marketplace).toBe("AMAZON_US");
    expect(p.currency).toBe("USD");
    expect(p.actions.find((a) => a.kind === "TRAMITE")!.detail).toContain("USPTO");
    // without Amazon US in the evaluation it cannot be planned, and says so
    const euOnly = { ...containers, primaryMarketplace: "AMAZON_DE" as const, markets: containers.markets.filter((m) => m.marketplace === "AMAZON_DE") };
    const plan = directorPlan(input([cand("eu", euOnly)]));
    expect(plan.chosen).toBeNull();
    expect(plan.skipped[0]!.reason).toContain("AMAZON_US");
    // a policy without a target market plans each candidate where it was evaluated (EUIPO for Amazon DE)
    const free = planProject(cand("de", de), input([]), { ...DIRECTOR_POLICY, targetMarketplace: null });
    expect(free.marketplace).toBe("AMAZON_DE");
    expect(free.launchExtras[0]!.concept).toContain("EUIPO");
    expect(free.launchExtras[0]!.eur).toBe(850);
  });

  it("adds calendar days without a clock", () => {
    expect(addDays("2026-12-10", 0)).toBe("2026-12-10");
    expect(addDays("2026-12-10", 22)).toBe("2027-01-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
  });

  it("buys the largest lot whose full cash cost fits the money for goods", () => {
    // budget for goods = 6000 − 5 % reserve (300) − samples (150) − inspection (250) = 5300 € → USD at 0.92 EUR/USD
    const budgetUsd = 5300 / 0.92;
    const lot = lotForBudget(containers, budgetUsd)!;
    const cash = (u: number) => {
      const ue = computeUnitEconomics(containers.product, { ...containers.sourcing, unitsPerShipment: u }, containers.markets[0]!, containers.fx);
      return (ue.landed.total + ue.landed.importVatRecoverable) * u;
    };
    expect(cash(lot.units)).toBeLessThanOrEqual(budgetUsd);
    expect(cash(lot.units + 1)).toBeGreaterThan(budgetUsd);
    // fixed shipment costs are spread over the lot actually bought, not the 2000 units of the evaluation
    expect(lot.ue.landed.fixedShipmentCosts).toBeCloseTo(1200 / lot.units, 6);
  });

  it("plans the whole project: lot, dates, PPC apart, three scenarios and the success check", () => {
    const p = planProject(cand("a", containers), input([]));
    expect(p.lot.spentEur).toBeLessThanOrEqual(6000);
    expect(p.lot.spentEur + p.lot.leftoverEur).toBeCloseTo(6000, 6);
    expect(p.lot.leftoverEur).toBeGreaterThanOrEqual(p.lot.reserveEur - 1e-6);
    // samples 10 + review 4 + negotiation 3 = PO on day 17; production 20 d; sea 30 d; receiving 7 d → on sale day 74
    const launch = p.timeline.find((t) => t.key === "LAUNCH")!;
    expect(p.timeline.find((t) => t.key === "PRODUCTION")!.day).toBe(17);
    expect(launch.day).toBe(17 + 20 + 30 + 7);
    expect(launch.date).toBe(addDays("2026-12-10", 74));
    const [cons, base, opt] = p.scenarios;
    expect(cons!.key).toBe("CONSERVADOR");
    expect(cons!.profit).toBeLessThan(base!.profit);
    expect(base!.profit).toBeLessThan(opt!.profit);
    expect(cons!.sellThroughDays!).toBeGreaterThan(base!.sellThroughDays!);
    // PPC is apart from the product budget: launch budget = base daily units × ramp × PPC share × cost per order × 30 days
    const daily = (650 / 30) * 0.4 * 0.5 * 0.7;
    expect(p.ppc.launchDailyBudget).toBeCloseTo(daily * p.ppc.costPerOrder, 1);
    // launch extras: USPTO application (350 USD × 0.92 = 322 €, official fee for 1 class) + photos 300 € (reference)
    expect(p.launchExtras.map((x) => x.eur)).toEqual([322, 300]);
    expect(p.launchExtras[0]!.concept).toContain("USPTO");
    expect(p.investment.totalEur).toBeCloseTo(6000 + p.investment.ppcEur + 622, 1);
    expect(p.actions.filter((a) => a.owner === "CEO" && a.kind === "PAGO").length).toBeGreaterThanOrEqual(4);
    expect(p.actions.map((a) => a.day)).toEqual([...p.actions.map((a) => a.day)].sort((x, y) => x - y));
    expect(p.success.checks).toHaveLength(4);
    expect(p.breakEven.units).toBeGreaterThan(0);
    expect(p.breakEven.units).toBeLessThan(p.lot.units);
  });

  it("is deterministic", () => {
    const i = input([cand("a", containers), cand("b", MAGNESIUM_GUMMIES)]);
    expect(JSON.stringify(directorPlan(i))).toBe(JSON.stringify(directorPlan(i)));
  });

  it("puts the money in a product that clears the Top 5 gates, and waits when none does", () => {
    const ready = directorPlan(input([cand("a", containers), cand("b", MAGNESIUM_GUMMIES, { topGate: "Colchón de precio" })]));
    expect(ready.chosen!.productId).toBe("a");
    expect(ready.status === "LISTO" || ready.status === "CONDICIONAL").toBe(true);
    const wait = directorPlan(input([cand("b", MAGNESIUM_GUMMIES, { topGate: "Colchón de precio" })]));
    expect(wait.status).toBe("ESPERAR");
    expect(wait.chosen!.conditions.join(" ")).toContain("Colchón de precio");
  });

  it("is conditional when the supplier's MOQ does not fit the budget", () => {
    const p = directorPlan(input([cand("g", MAGNESIUM_GUMMIES)]));
    expect(p.chosen!.lot.moqOk).toBe(false);
    expect(p.status).toBe("CONDICIONAL");
    expect(p.chosen!.conditions[0]).toContain("pedido mínimo");
  });

  it("never invests in what is not a PASS, a duplicate or a decided-against product", () => {
    const p = directorPlan(input([
      cand("r", containers, { verdict: "REVIEW" }), cand("d", NECK_FAN, { duplicate: true }), cand("x", containers, { stage: "REJECTED" }),
    ]));
    expect(p.status).toBe("SIN_CANDIDATOS");
    expect(p.chosen).toBeNull();
    expect(p.skipped).toHaveLength(3);
  });

  it("explains why a product cannot be planned", () => {
    const p = directorPlan(input([cand("c", OFFICE_CHAIR)]));
    expect(p.skipped[0]!.reason.length).toBeGreaterThan(10);
  });

  it("lowers the conservative price with the optimistic bias of real launches", () => {
    const plain = planProject(cand("a", containers), input([]));
    const learned = planProject(cand("a", containers), input([], { priceBias: -0.12 }));
    expect(learned.scenarios[0]!.price).toBeCloseTo(plain.unit.price * 0.88, 2);
    expect(learned.scenarios[0]!.profit).toBeLessThan(plain.scenarios[0]!.profit);
    expect(learned.scenarios[1]!.profit).toBe(plain.scenarios[1]!.profit);
  });

  it("flags a PPC above the CEO's ceiling", () => {
    const p = planProject(cand("a", containers), input([], { budget: { productEur: 6000, ppcCapEur: 100, includeLaunchExtras: false } }));
    expect(p.ppc.overCap).toBe(true);
    expect(p.conditions.join(" ")).toContain("tope");
    expect(p.launchExtras).toHaveLength(0);
  });

  it("writes report lines", () => {
    const lines = directorLines(directorPlan(input([cand("a", containers)])));
    expect(lines[0]).toContain("Director de Proyecto");
    expect(lines.some((l) => l.includes("Conservador"))).toBe(true);
    expect(DIRECTOR_POLICY.budget.productEur).toBe(6000);
  });
});
