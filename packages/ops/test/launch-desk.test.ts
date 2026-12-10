import { describe, expect, it } from "vitest";
import { DEFAULT_POLICY, SILICONE_CONTAINERS, computeUnitEconomics, convert, type CandidateInput } from "@evolvix/gatekeeper";
import { directorPlan, planProject, type DirectorCandidate, type DirectorInput } from "../src/director.js";
import { LAUNCH_DESK_POLICY, launchDesk } from "../src/launch-desk.js";

const cand = (id: string, input: CandidateInput, over: Partial<DirectorCandidate> = {}): DirectorCandidate => ({
  productId: id, name: input.product.name, category: input.product.category, stage: "REVIEW", input,
  totalScore: 78, verdict: "PASS", robustness: 0.86, priceCushion: 0.14, costCushion: 0.3, weakestMetric: null,
  duplicate: false, topGate: null, ...over,
});
const input = (candidates: DirectorCandidate[]): DirectorInput => ({
  date: "2026-12-10", budget: { productEur: 6000, ppcCapEur: null, includeLaunchExtras: true },
  receivingDays: DEFAULT_POLICY.leadTime.receivingDays, candidates,
});
const containers = { ...SILICONE_CONTAINERS, sourcing: { ...SILICONE_CONTAINERS.sourcing, moq: 500 } };
const agent = (p: ReturnType<typeof planProject>, key: string) => p.desk.departments.flatMap((d) => d.agents).find((a) => a.key === key)!;

describe("Mesa de lanzamiento", () => {
  it("has four departments with their agents and adds dated steps to the Director's plan", () => {
    const p = planProject(cand("a", containers), input([]));
    expect(p.desk.departments.map((d) => d.key)).toEqual(["IMPORT", "LEGAL", "TAX", "SECTORS"]);
    expect(p.desk.departments[0]!.agents.map((a) => a.key)).toEqual(["TARIFF_AGENT", "CUSTOMS_AGENT", "PURCHASING_AGENT"]);
    for (const s of p.desk.steps) expect(p.actions.some((a) => a.step === s.step && a.agent === s.agent && a.day === s.day)).toBe(true);
    expect(p.actions.map((a) => a.day)).toEqual([...p.actions.map((a) => a.day)].sort((x, y) => x - y));
    // a licensed person always confirms the tariff classification and the trademark filing
    expect(agent(p, "TARIFF_AGENT").confirmWith).toContain("agente de aduanas");
    expect(agent(p, "TRADEMARK_AGENT").confirmWith).toContain("abogado");
  });

  it("tariff agent: the extra tariff costs exactly the customs value × the points × the lot, and finds the cushion", () => {
    const p = planProject(cand("a", containers), input([]));
    const t = p.desk.tariff;
    const units = p.lot.units;
    const ue = (extra: number) => computeUnitEconomics(containers.product, { ...containers.sourcing, unitsPerShipment: units },
      { ...containers.markets[0]!, additionalTariffRate: containers.markets[0]!.additionalTariffRate + extra }, containers.fx);
    // US duty is on the FOB customs value; MPF and HMF depend on the value, not the rate → +10 pp adds 0.10 × value to the landed cost
    expect(ue(0.1).landed.total - ue(0).landed.total).toBeCloseTo(0.1 * t.customsValuePerUnit, 9);
    // the lot loses that unit profit (net of what the economics already writes off) × the units, in EUR
    const plus10 = t.stress.find((s) => s.extraPoints === 0.1)!;
    expect(plus10.lotProfitDeltaEur).toBeCloseTo(convert((ue(0.1).netProfit - ue(0).netProfit) * units, "USD", "EUR", containers.fx), 1);
    // at the cushion the conservative scenario makes ~0
    const cons = p.scenarios.find((s) => s.key === "CONSERVADOR")!.eur.profit;
    const atCushion = cons + convert((ue(t.cushionPoints!).netProfit - ue(0).netProfit) * units, "USD", "EUR", containers.fx);
    expect(Math.abs(atCushion)).toBeLessThan(1);
    expect(agent(p, "TARIFF_AGENT").status).toBe("OK");
    expect(p.actions.some((a) => a.agent === "TARIFF_AGENT" && a.day === 0 && a.owner === "CEO")).toBe(true);
  });

  it("customs agent: importer of record, broker and bond at the PO, ISF before the ship leaves (sea), documents before", () => {
    const p = planProject(cand("a", containers), input([]));
    const steps = p.actions.filter((a) => a.agent === "CUSTOMS_AGENT");
    const shipped = p.timeline.find((t) => t.key === "SEA")!.day;
    expect(steps.find((s) => s.step.includes("importador"))!.day).toBe(0);
    expect(steps.find((s) => s.step.includes("ISF"))!.day).toBe(shipped - LAUNCH_DESK_POLICY.customs.isfDaysBeforeShipping);
    expect(steps.find((s) => s.step.includes("Documentos"))!.day).toBeLessThan(shipped);
    // air freight: no ISF
    const air = { ...containers, sourcing: { ...containers.sourcing, freight: { ...containers.sourcing.freight!, mode: "AIR" as const, ratePerKg: 6, ratePerCbm: undefined } } };
    expect(planProject(cand("b", air), input([])).actions.some((a) => a.step.includes("ISF"))).toBe(false);
  });

  it("purchasing agent: prepares the MOQ negotiation only when the lot does not reach it", () => {
    const ok = planProject(cand("a", containers), input([]));
    expect(agent(ok, "PURCHASING_AGENT").status).toBe("OK");
    const short = planProject(cand("a", { ...containers, sourcing: { ...containers.sourcing, moq: 1000 } }), input([]));
    const a = agent(short, "PURCHASING_AGENT");
    expect(a.status).toBe("ATENCION");
    expect(a.findings.join(" ")).toContain("trial order of");
    expect(short.actions.some((x) => x.agent === "PURCHASING_AGENT")).toBe(true);
  });

  it("trademark agent: USPTO with a US attorney; a trademark conflict blocks and the Director plans another product", () => {
    const p = planProject(cand("a", containers), input([]));
    const tm = agent(p, "TRADEMARK_AGENT");
    expect(tm.findings.join(" ")).toContain("Clase de Niza 21");
    expect(tm.findings.join(" ")).toContain("abogado colegiado en EE. UU.");
    const conflict = { ...containers, id: "conflict", legal: { ...containers.legal, trademarkConflict: true } };
    const blocked = planProject(cand("x", conflict), input([]));
    expect(blocked.desk.status).toBe("BLOQUEA");
    expect(blocked.conditions.some((c) => c.startsWith("Mesa de lanzamiento"))).toBe(true);
    // with a clean alternative, the Director picks it; alone, it waits
    const plan = directorPlan(input([cand("x", conflict, { totalScore: 90 }), cand("a", containers)]));
    expect(plan.chosen!.productId).toBe("a");
    expect(plan.alternatives[0]!.reason).toContain("mesa de lanzamiento");
    expect(directorPlan(input([cand("x", conflict)])).status).toBe("ESPERAR");
  });

  it("tax agent: profit after the reference corporate tax, never a tax on a loss", () => {
    const p = planProject(cand("a", containers), input([]));
    for (const a of p.desk.tax.afterTax) {
      expect(a.taxEur).toBeCloseTo(Math.max(0, a.profitEur) * LAUNCH_DESK_POLICY.tax.incomeTaxRate, 1);
      expect(a.afterTaxEur).toBeCloseTo(a.profitEur - a.taxEur, 1);
    }
    expect(agent(p, "TAX_AGENT").findings.join(" ")).toContain("W-8BEN-E");
    const loss = launchDesk({
      candidate: containers, sector: "Cocina", pipelineSectors: [], units: 900, ue: computeUnitEconomics(containers.product, containers.sourcing, containers.markets[0]!, containers.fx),
      currency: "USD", region: "US", days: { po: 17, shipped: 37, arrival: 67, onSale: 74, negotiation: 14 },
      scenarios: [{ key: "CONSERVADOR", label: "Conservador", profitEur: -500 }], moq: 500, budgetEur: 6000, trademark: null,
    });
    expect(loss.tax.afterTax[0]).toMatchObject({ taxEur: 0, afterTaxEur: -500 });
    // no cushion, but a bad case that already loses is the Director's condition: the tariff agent warns, it does not block
    expect(loss.tariff.cushionPoints).toBe(0);
    const tariff = loss.departments[0]!.agents[0]!;
    expect(tariff.status).toBe("ATENCION");
    expect(tariff.findings.join(" ")).toContain("ya pierde dinero");
    expect(loss.blockers.some((b) => b.startsWith("Aranceles"))).toBe(false);
  });

  it("the Head of Sectors creates one specialist per sector of the pipeline; the product's own goes first with its requirements", () => {
    const pet = { ...containers, id: "pet", product: { ...containers.product, name: "Pet bowl", category: "Pet Supplies > Bowls" } };
    const odd = { ...containers, id: "odd", product: { ...containers.product, name: "Odd thing", category: "Musical Instruments > Strings" } };
    const p = planProject(cand("a", containers), input([cand("a", containers), cand("pet", pet), cand("odd", odd), cand("dup", pet, { duplicate: true })]));
    expect(p.desk.specialists.map((s) => s.sector)).toEqual(["Hogar y cocina", "Mascotas", "Musical Instruments"]);
    expect(p.desk.specialists[0]).toMatchObject({ isChosen: true, hasPlaybook: true });
    expect(p.desk.specialists.find((s) => s.sector === "Musical Instruments")!.hasPlaybook).toBe(false);
    const own = agent(p, p.desk.specialists[0]!.key);
    expect(own.findings.join(" ")).toContain("FDA food-contact");
    expect(own.status).toBe("ATENCION");
    // a requirement that cannot be met blocks
    const impossible = { ...containers, legal: { ...containers.legal, certificationStatus: { US_FDA_FOOD_CONTACT: "NOT_FEASIBLE" as const } } };
    expect(planProject(cand("a", impossible), input([])).desk.status).toBe("BLOQUEA");
  });

  it("is deterministic", () => {
    const a = planProject(cand("a", containers), input([]));
    const b = planProject(cand("a", containers), input([]));
    expect(JSON.stringify(a.desk)).toBe(JSON.stringify(b.desk));
  });
});
