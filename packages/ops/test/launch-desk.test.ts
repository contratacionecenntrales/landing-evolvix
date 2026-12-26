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
    expect(p.desk.departments.map((d) => d.key)).toEqual(["IMPORT", "LOGISTICS", "QUALITY", "LEGAL", "TAX", "SECTORS"]);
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

  it("logistics agent: volume and weight of the real lot, LCL or a container quote, dangerous goods, booking before the goods are ready", () => {
    const p = planProject(cand("a", containers), input([]));
    const dim = containers.product.dimensions;
    // hand calc: 20 × 15 × 8 cm = 2.4 l per unit; × lot units
    expect(p.desk.logistics.cbm).toBeCloseTo((20 * 15 * 8 / 1e6) * p.lot.units, 2);
    expect(p.desk.logistics.weightKg).toBeCloseTo(dim.weightKg * p.lot.units, 2);
    expect(p.desk.logistics.suggestFcl).toBe(false);
    const shipped = p.timeline.find((t) => t.key === "SEA")!.day;
    const book = p.actions.find((a) => a.agent === "FREIGHT_AGENT")!;
    expect(book.day).toBe(shipped - LAUNCH_DESK_POLICY.logistics.bookFreightDaysBeforeShipping);
    expect(agent(p, "FREIGHT_AGENT").status).toBe("OK");
    // a bulkier product: a 20' container quote only from 15 m³ in the lot; lithium = dangerous goods to watch
    const bulky = { ...containers, product: { ...containers.product, dimensions: { ...dim, lengthCm: 30, widthCm: 25, heightCm: 15 }, attributes: { ...containers.product.attributes, lithiumBattery: true, containsBattery: true } } };
    const b = planProject(cand("b", bulky), input([]));
    expect(b.desk.logistics.suggestFcl).toBe(b.desk.logistics.cbm >= LAUNCH_DESK_POLICY.logistics.fclQuoteFromCbm);
    expect(agent(b, "FREIGHT_AGENT")).toMatchObject({ status: "ATENCION", findings: expect.arrayContaining([expect.stringMatching(/Mercancía peligrosa/)]) });
    // 7000 containers = 16,8 m³ ≥ 15 → ask for a full container too
    const big = launchDesk({
      candidate: containers, sector: "Hogar y cocina", pipelineSectors: [], units: 7000, ue: computeUnitEconomics(containers.product, { ...containers.sourcing, unitsPerShipment: 7000 }, containers.markets[0]!, containers.fx),
      currency: "USD", region: "US", days: { po: 17, shipped: 37, arrival: 67, onSale: 74, negotiation: 14 },
      scenarios: [{ key: "CONSERVADOR", label: "Conservador", profitEur: 9000 }], moq: 500, budgetEur: 40000, trademark: null,
    });
    expect(big.logistics).toMatchObject({ cbm: 16.8, suggestFcl: true });
  });

  it("quality agent: the competitors' frequent defects go on the sample checklist and the lot is inspected with ANSI/ASQ Z1.4 level II", () => {
    const p = planProject(cand("a", containers), input([]));
    const q = p.desk.quality;
    // 936 units → the 501-1200 row: 80 samples, ≤ 5 major (AQL 2.5), ≤ 7 minor (AQL 4.0)
    expect(q).toMatchObject({ lot: p.lot.units, sample: 80, acceptMajor: 5, acceptMinor: 7 });
    // the sandbox reviews: «Tapas que gotean» 32 % (fixable) and «Grietas tras lavavajillas» 15 % (not fixable) cross the 15 % bar
    expect(q.mustFix.map((m) => [m.theme, m.solvable])).toEqual([["Tapas que gotean", true], ["Grietas tras lavavajillas", false]]);
    const qa = agent(p, "QUALITY_AGENT");
    expect(qa.status).toBe("ATENCION");
    expect(qa.findings.join(" ")).toMatch(/Exigir en la muestra: corregir «Tapas que gotean»/);
    const inspection = p.actions.find((a) => a.step === "Inspección pre-envío")!.day;
    expect(p.actions.find((a) => a.agent === "QUALITY_AGENT" && a.step.startsWith("Criterios"))!.day).toBe(inspection - LAUNCH_DESK_POLICY.quality.criteriaDaysBeforeInspection);
    // without mined reviews the checklist is blind: it says so
    const blind = planProject(cand("a", { ...containers, reviews: undefined }), input([]));
    expect(agent(blind, "QUALITY_AGENT").findings[0]).toMatch(/Sin reseñas 1-3★/);
    expect(blind.desk.quality.mustFix).toEqual([]);
  });
});
