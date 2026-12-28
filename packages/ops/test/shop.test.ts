import { describe, expect, it } from "vitest";
import { DEFAULT_POLICY, SILICONE_CONTAINERS, type CandidateInput } from "@evolvix/gatekeeper";
import { budgetForUnits, DIRECTOR_POLICY, type DirectorCandidate, type DirectorInput } from "../src/director.js";
import { STORE_POLICY, storeLines, storePlan, subNicheOf } from "../src/shop.js";

const variant = (name: string, category: string, over: { unitCost?: number; moq?: number } = {}): CandidateInput => ({
  ...SILICONE_CONTAINERS,
  product: { ...SILICONE_CONTAINERS.product, name, category },
  sourcing: { ...SILICONE_CONTAINERS.sourcing, moq: over.moq ?? 300, unitCost: over.unitCost ?? SILICONE_CONTAINERS.sourcing.unitCost },
});
const cand = (id: string, input: CandidateInput, over: Partial<DirectorCandidate> = {}): DirectorCandidate => ({
  productId: id, name: input.product.name, category: input.product.category, stage: "REVIEW", input,
  totalScore: 78, verdict: "PASS", robustness: 0.86, priceCushion: 0.14, costCushion: 0.3, weakestMetric: null,
  duplicate: false, topGate: null, ...over,
});
const input = (candidates: DirectorCandidate[], over: Partial<DirectorInput> = {}): DirectorInput => ({
  date: "2026-12-12", budget: { productEur: 6000, ppcCapEur: null, includeLaunchExtras: true },
  receivingDays: DEFAULT_POLICY.leadTime.receivingDays, candidates, ...over,
});

const food = cand("a-food", variant("Collapsible Food Containers", "Home & Kitchen > Food Storage", { unitCost: 2.2 }));
const foodWorse = cand("b-food", variant("Silicone Food Boxes", "Home & Kitchen > Food Storage", { unitCost: 4.2 }));
const pantry = cand("c-pantry", variant("Pantry Organizer Bins", "Home & Kitchen > Pantry Organization", { unitCost: 2.3 }));
const lunch = cand("d-lunch", variant("Bento Lunch Box", "Home & Kitchen > Lunch Boxes", { unitCost: 2.4 }));
const pet = cand("e-pet", variant("Pet Grooming Glove", "Pet Supplies > Grooming"));
const review = cand("f-drawer", variant("Drawer Divider Set", "Home & Kitchen > Drawer Organizers"), { verdict: "REVIEW", totalScore: 64, weakestMetric: "M02_SATURATION" });

describe("Tienda multi-sub-nicho", () => {
  it("names the sub-niche from the marketplace's category path (or the name when the path is flat)", () => {
    expect(subNicheOf("Home & Kitchen > Kitchen Storage > Food Storage", "x")).toEqual({ key: "food storage", label: "Food Storage" });
    expect(subNicheOf("Gadgets", "Bladeless neck fan")).toEqual({ key: "bladeless", label: "Bladeless" });
  });

  it("spreads 6.000 € over several sub-niches of one niche: MOQ first, one product per sub-niche, one trademark", () => {
    const s = storePlan(input([foodWorse, pet, food, pantry, lunch, review]));
    expect(s.brand?.niche).toBe("Hogar y cocina");
    expect(s.brand?.codename).toBe("EVX-HOGA");
    // one product per sub-niche: the cheaper food containers win their sub-niche over the dearer ones
    expect(s.subNiches.map((x) => x.productId).sort()).toEqual(["a-food", "c-pantry", "d-lunch"]);
    expect(s.subNiches.map((x) => x.productId)).not.toContain("b-food");
    // every sub-niche gets at least its MOQ budget and never more than its cover cap; the total never exceeds the budget
    for (const x of s.subNiches) {
      expect(x.allocationEur).toBeGreaterThanOrEqual(x.moqBudgetEur - 0.01);
      expect(x.allocationEur).toBeLessThanOrEqual(x.capBudgetEur + 0.01);
      expect(x.moqOk).toBe(true);
      expect(x.units).toBeGreaterThanOrEqual(300);
    }
    expect(s.totals!.stockEur).toBeLessThanOrEqual(6000);
    expect(s.totals!.stockEur + s.reserveForNextEur).toBeCloseTo(6000, 1);
    // one consolidated import: each of the 3 sub-niches carries a third of the shipment's fixed costs, so its MOQ costs less alone
    expect(s.freightShare).toBeCloseTo(1 / 3, 6);
    const f = food.input.sourcing.freight!;
    const shared = { ...food.input, sourcing: { ...food.input.sourcing, freight: { ...f, fixedCostPerShipment: f.fixedCostPerShipment / 3 } } };
    const foodSub = s.subNiches.find((x) => x.productId === "a-food")!;
    expect(foodSub.moqBudgetEur).toBeCloseTo(budgetForUnits(shared, 300, "AMAZON_US"), 1);
    expect(foodSub.moqBudgetEur).toBeLessThan(budgetForUnits(food.input, 300, "AMAZON_US"));
    // diversifying was weighed: 1, 2 and 3 sub-niches, the chosen one is the most with no sub-niche losing in the bad case
    expect(s.byCount.map((x) => x.subNiches)).toEqual([1, 2, 3]);
    expect(s.byCount.find((x) => x.chosen)).toMatchObject({ subNiches: 3, everyOneSurvives: true });
    // one trademark for the store: the other sub-niches' fees are saved
    expect(s.totals!.trademarkSavedEur).toBeGreaterThan(0);
    const fees = s.subNiches.flatMap((x) => x.plan.launchExtras).filter((x) => x.concept.startsWith("Solicitud de marca"));
    expect(s.totals!.trademarkSavedEur).toBeCloseTo(fees.slice(1).reduce((t, x) => t + x.eur, 0), 1);
    // the store's base profit = the sub-niches' + the saved fees
    const base = s.totals!.scenarios.find((x) => x.key === "BASE")!;
    expect(base.profitEur).toBeCloseTo(s.subNiches.reduce((t, x) => t + x.scenarios.find((y) => y.key === "BASE")!.profitEur, 0) + s.totals!.trademarkSavedEur, 1);
    expect(s.totals!.curve.at(-1)!.base).toBeCloseTo(base.profitEur, 0);
    // the REVIEW product opens a pending sub-niche, the scouts get ideas for sub-niches nobody covers
    expect(s.pending.some((p) => p.kind === "PRODUCTO" && p.productId === "f-drawer")).toBe(true);
    expect(s.pending.filter((p) => p.kind === "IDEA").every((p) => !/food storage|drawer|lunch|pantry/i.test(p.subNiche))).toBe(true);
    expect(s.missions.length).toBeGreaterThan(0);
    // the Pet niche was weighed and not chosen
    expect(s.niches.find((n) => n.niche === "Mascotas")).toMatchObject({ funded: 1, chosen: false });
    expect(s.status).toBe(s.conditions.length ? "CONDICIONAL" : "TIENDA_LISTA");
    expect(storeLines(s)[0]).toContain("EVX-HOGA");
    // deterministic
    expect(storePlan(input([foodWorse, pet, food, pantry, lunch, review]))).toEqual(s);
  });

  it("checks every chosen marketplace: the lead gets the stock, the rest say if they are viable and if they share the import", () => {
    const s = storePlan({ ...input([food, pantry]), settings: { marketplaces: ["AMAZON_US", "WALMART_US", "AMAZON_DE", "AMAZON_FR"] } });
    const m = s.subNiches[0]!.markets;
    expect(m[0]).toMatchObject({ marketplace: "AMAZON_US", status: "PRINCIPAL", lead: true });
    expect(m.find((x) => x.marketplace === "WALMART_US")).toMatchObject({ sharesStock: true });
    expect(["VIABLE", "NO_VIABLE"]).toContain(m.find((x) => x.marketplace === "WALMART_US")!.status);
    expect(m.find((x) => x.marketplace === "AMAZON_DE")).toMatchObject({ sharesStock: false });
    expect(m.find((x) => x.marketplace === "AMAZON_FR")).toMatchObject({ status: "SIN_EVALUAR" });
    // the lead can be another marketplace: a product not evaluated there cannot be stocked for it
    const de = storePlan({ ...input([food]), settings: { marketplaces: ["AMAZON_DE"] } });
    expect(de.lead).toBe("AMAZON_DE");
    expect(de.subNiches[0]!.plan.marketplace).toBe("AMAZON_DE");
    const fr = storePlan({ ...input([food]), settings: { marketplaces: ["AMAZON_FR"] } });
    expect(fr.status).toBe("SIN_PRODUCTOS");
    expect(fr.pending[0]!.reason).toContain("AMAZON_FR");
  });

  it("never opens a sub-niche that loses money in the bad case: fewer sub-niches, and it says why and what diversifying costs", () => {
    const dearPantry = cand("c-pantry", variant("Pantry Organizer Bins", "Home & Kitchen > Pantry Organization", { unitCost: 3.3 }));
    const s = storePlan(input([cand("a-food", variant("Collapsible Food Containers", "Home & Kitchen > Food Storage")), dearPantry]));
    expect(s.subNiches.map((x) => x.productId)).toEqual(["a-food"]);
    expect(s.byCount.find((x) => x.subNiches === 2)).toMatchObject({ everyOneSurvives: false, chosen: false });
    expect(s.pending.find((p) => p.productId === "c-pantry")!.reason).toMatch(/pierde en el caso malo/);
    expect(s.subNiches.every((x) => x.scenarios.find((y) => y.key === "CONSERVADOR")!.profitEur >= 0)).toBe(true);
  });

  it("when no MOQ fits, the best sub-niche gets the budget with the MOQ as a condition; a single sub-niche is never called a store", () => {
    const big = cand("g-big", variant("Collapsible Food Containers XL", "Home & Kitchen > Food Storage", { moq: 1000 }));
    const s = storePlan(input([big]));
    expect(s.subNiches).toHaveLength(1);
    expect(s.subNiches[0]!.moqOk).toBe(false);
    expect(s.status).toBe("CONDICIONAL");
    expect(s.conditions[0]).toContain(`al menos ${STORE_POLICY.minSubNiches}`);
    expect(s.conditions.some((c) => c.includes("pedido mínimo"))).toBe(true);
  });

  it("leaves out vetoed and non-PASS products and respects the niche the CEO picks", () => {
    const vetoed = cand("h-veto", variant("Lunch Bag", "Home & Kitchen > Lunch Bags"), { team: { reviewed: true, vetoed: true, reasons: ["Jarvis propone descartar"], proposal: "REJECT" } });
    const s = storePlan(input([food, vetoed]));
    expect(s.subNiches.map((x) => x.productId)).toEqual(["a-food"]);
    expect(s.pending.find((p) => p.productId === "h-veto")!.reason).toContain("veta");
    const petOnly = storePlan({ ...input([food, pantry, pet]), settings: { niche: "Mascotas" } });
    expect(petOnly.brand?.niche).toBe("Mascotas");
    expect(storePlan(input([review])).status).toBe("SIN_PRODUCTOS");
    expect(DIRECTOR_POLICY.targetMarketplace).toBe("AMAZON_US");
  });
});
