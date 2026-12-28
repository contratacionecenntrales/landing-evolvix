import { describe, expect, it } from "vitest";
import { DELEGATION_POLICY, planDelegatedDecisions, type DelegationFacts } from "../src/delegation.js";

const screenedAll = Object.fromEntries("abcdexy".split("").map((id) => [`p-${id}`, null]));
const base: DelegationFacts = { proposals: [], approvedToday: 0, topPicks: { date: "2026-12-08", screened: screenedAll }, opportunities: [], calibration: null, readings: [] };
const proposal = (id: string, type: "APPROVE" | "REJECT" | "HOLD", verdict: string, score: number) =>
  ({ productId: `p-${id}`, name: `Producto ${id}`, evaluationId: `e-${id}`, jarvisRunId: `r-${id}`, type, verdict, score, rationale: "Motivo de Jarvis." });

describe("F16 · CEO delegado", () => {
  it("sigue a Jarvis en REJECT y HOLD, y solo aprueba con PASS por encima del mínimo", () => {
    const plan = planDelegatedDecisions({
      ...base,
      proposals: [proposal("a", "APPROVE", "PASS", 80), proposal("b", "APPROVE", "PASS", 71), proposal("c", "APPROVE", "REVIEW", 75), proposal("d", "REJECT", "REJECT", 40), proposal("e", "HOLD", "REVIEW", 62)],
    });
    const byId = Object.fromEntries(plan.decisions.map((d) => [d.kind === "PRODUCT" ? d.evaluationId : d.kind, d]));
    expect(byId["e-a"]).toMatchObject({ type: "APPROVE", jarvisRunId: "r-a" });
    expect(byId["e-b"]).toMatchObject({ type: "HOLD" }); // PASS but below 72
    expect(byId["e-c"]).toMatchObject({ type: "HOLD" }); // Jarvis says approve, the Gatekeeper does not give PASS
    expect(byId["e-d"]).toMatchObject({ type: "REJECT" });
    expect(byId["e-e"]).toMatchObject({ type: "HOLD" });
    expect(plan.decisions.every((d) => d.rationale.length > 10)).toBe(true);
  });

  it("limita las aprobaciones diarias y deja las mejores (el resto espera a mañana)", () => {
    const plan = planDelegatedDecisions({ ...base, approvedToday: 1, proposals: [proposal("x", "APPROVE", "PASS", 74), proposal("y", "APPROVE", "PASS", 90)] });
    const approved = plan.decisions.filter((d) => d.kind === "PRODUCT" && d.type === "APPROVE");
    expect(approved).toHaveLength(DELEGATION_POLICY.product.maxApprovalsPerDay - 1);
    expect(approved[0]).toMatchObject({ evaluationId: "e-y" });
    expect(plan.deferred.join(" ")).toMatch(/Producto x.*mañana/);
  });

  it("acepta una calibración que no empeora nada en su prueba y rechaza la que pierde ganadores o deja pasar perdedores", () => {
    const oos = { folds: 5, foldsWithProposal: 5, stable: true, base: { scoreAuc: 0.7, winnersCaught: 0.6, losersPassed: 2 }, proposed: { scoreAuc: 0.72, winnersCaught: 0.6, losersPassed: 2 } };
    const good = planDelegatedDecisions({ ...base, calibration: { id: "c1", version: "v-cal", base: { scoreAuc: 0.7, winnersCaught: 0.6, losersPassed: 2 }, proposed: { scoreAuc: 0.74, winnersCaught: 0.6, losersPassed: 1 }, outOfSample: oos } });
    expect(good.decisions[0]).toMatchObject({ kind: "POLICY", decision: "ACCEPT", runId: "c1" });
    const bad = planDelegatedDecisions({ ...base, calibration: { id: "c2", version: "v", base: { scoreAuc: 0.7, winnersCaught: 0.6, losersPassed: 1 }, proposed: { scoreAuc: 0.72, winnersCaught: 0.5, losersPassed: 2 } } });
    expect(bad.decisions[0]).toMatchObject({ kind: "POLICY", decision: "REJECT" });
    expect(bad.decisions[0]!.rationale).toMatch(/pierde ganadores.*más perdedores/);
  });

  it("exige la prueba fuera de muestra: rechaza la que no la tiene, la inestable y la que empeora con lanzamientos no vistos", () => {
    const inSample = { base: { scoreAuc: 0.7, winnersCaught: 0.6, losersPassed: 2 }, proposed: { scoreAuc: 0.8, winnersCaught: 0.8, losersPassed: 0 } };
    const oos = { folds: 5, foldsWithProposal: 4, stable: true, base: { scoreAuc: 0.7, winnersCaught: 0.6, losersPassed: 2 }, proposed: { scoreAuc: 0.71, winnersCaught: 0.6, losersPassed: 2 } };
    const plan = (o: typeof oos | null) => planDelegatedDecisions({ ...base, calibration: { id: "c", version: "v", ...inSample, outOfSample: o } }).decisions[0]!;
    expect(plan(oos)).toMatchObject({ decision: "ACCEPT", rationale: expect.stringMatching(/fuera de muestra \(5 particiones/) });
    expect(plan(null)).toMatchObject({ decision: "REJECT", rationale: expect.stringMatching(/no tiene prueba fuera de muestra/) });
    expect(plan({ ...oos, foldsWithProposal: 1, stable: false })).toMatchObject({ decision: "REJECT", rationale: expect.stringMatching(/no es estable: solo 1 de 5/) });
    // looks better in sample, but lets a loser through on launches it did not see: overfitting
    expect(plan({ ...oos, proposed: { scoreAuc: 0.69, winnersCaught: 0.6, losersPassed: 3 } })).toMatchObject({ decision: "REJECT", rationale: expect.stringMatching(/fuera de muestra deja pasar más perdedores \(2 → 3\)/) });
  });

  it("abre nicho solo para oportunidades con cribado suficiente y confirma resultados solo con el TACoS leído", () => {
    const plan = planDelegatedDecisions({
      ...base,
      opportunities: [{ missionId: "m", key: "k1", name: "Fuente", score: 0.82 }, { missionId: "m", key: "k2", name: "Cepillo", score: 0.41 }],
      readings: [{ readingId: "s1", product: "Contenedores", marketplace: "AMAZON_US", suggestedTacos: 0.083 }, { readingId: "s2", product: "Contenedores", marketplace: "TIKTOK_US", suggestedTacos: null }],
    });
    expect(plan.decisions.filter((d) => d.kind === "OPPORTUNITY").map((d) => d.kind === "OPPORTUNITY" && d.key)).toEqual(["k1"]);
    expect(plan.decisions.find((d) => d.kind === "RESULT")).toMatchObject({ readingId: "s1", tacos: 0.083 });
    expect(plan.deferred.join(" ")).toMatch(/Cepillo.*no se abre nicho/);
    expect(plan.deferred.join(" ")).toMatch(/TIKTOK_US.*falta el TACoS/);
  });

  it("solo aprueba lo que supera todos los filtros del Top 5; sin el filtro de hoy, espera", () => {
    const proposals = [proposal("a", "APPROVE", "PASS", 85), proposal("b", "APPROVE", "PASS", 80), proposal("c", "APPROVE", "PASS", 78)];
    const plan = planDelegatedDecisions({ ...base, proposals, topPicks: { date: "2026-12-08", screened: { "p-a": null, "p-b": "Colchón de precio < 12 % o de coste < 20 %" } } });
    const byId = Object.fromEntries(plan.decisions.map((d) => [d.kind === "PRODUCT" ? d.evaluationId : d.kind, d]));
    expect(byId["e-a"]).toMatchObject({ type: "APPROVE", rationale: expect.stringMatching(/filtros del Top 5/) });
    expect(byId["e-b"]).toMatchObject({ type: "HOLD", rationale: expect.stringMatching(/no supera el filtro del Top 5 \(Colchón/) });
    expect(byId["e-c"]).toBeUndefined(); // not screened today: waits, nothing recorded
    expect(plan.deferred.join(" ")).toMatch(/Producto c.*no estaba en el filtro del Top 5/);
    // a product that failed a gate does not use the daily cap
    expect(plan.decisions.filter((d) => d.kind === "PRODUCT" && d.type === "APPROVE")).toHaveLength(1);

    const waiting = planDelegatedDecisions({ ...base, proposals, topPicks: null });
    expect(waiting.decisions).toHaveLength(0);
    expect(waiting.deferred.join(" ")).toMatch(/en espera del filtro del Top 5 de hoy/);
    // REJECT and HOLD never wait for the Top 5
    expect(planDelegatedDecisions({ ...base, topPicks: null, proposals: [proposal("d", "REJECT", "REJECT", 40)] }).decisions).toHaveLength(1);
  });

  it("no aprueba lo que la mesa de responsables rechaza en su última ronda (y una duda no frena)", () => {
    const plan = planDelegatedDecisions({
      ...base,
      proposals: [proposal("a", "APPROVE", "PASS", 80), proposal("b", "APPROVE", "PASS", 79)],
      heads: { "p-a": { vote: "NO", reason: "Veto de Riesgo: se rompe con poco." }, "p-b": { vote: "DUDA", reason: "Falta convencer a: logística." } },
    });
    const byId = Object.fromEntries(plan.decisions.map((d) => [d.kind === "PRODUCT" ? d.evaluationId : d.kind, d]));
    expect(byId["e-a"]).toMatchObject({ type: "HOLD" });
    expect(byId["e-a"]!.rationale).toContain("mesa de responsables dice no: Veto de Riesgo");
    expect(byId["e-b"]).toMatchObject({ type: "APPROVE" });
  });

  it("es determinista (mismos hechos, mismas decisiones)", () => {
    const f = { ...base, proposals: [proposal("a", "APPROVE", "PASS", 80), proposal("b", "REJECT", "REJECT", 30)] };
    expect(planDelegatedDecisions(f)).toEqual(planDelegatedDecisions(structuredClone(f)));
  });
});
