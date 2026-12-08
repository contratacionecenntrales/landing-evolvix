import { describe, expect, it } from "vitest";
import { DELEGATION_POLICY, planDelegatedDecisions, type DelegationFacts } from "../src/delegation.js";

const base: DelegationFacts = { proposals: [], approvedToday: 0, opportunities: [], calibration: null, readings: [] };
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
    const good = planDelegatedDecisions({ ...base, calibration: { id: "c1", version: "v-cal", base: { scoreAuc: 0.7, winnersCaught: 0.6, losersPassed: 2 }, proposed: { scoreAuc: 0.74, winnersCaught: 0.6, losersPassed: 1 } } });
    expect(good.decisions[0]).toMatchObject({ kind: "POLICY", decision: "ACCEPT", runId: "c1" });
    const bad = planDelegatedDecisions({ ...base, calibration: { id: "c2", version: "v", base: { scoreAuc: 0.7, winnersCaught: 0.6, losersPassed: 1 }, proposed: { scoreAuc: 0.72, winnersCaught: 0.5, losersPassed: 2 } } });
    expect(bad.decisions[0]).toMatchObject({ kind: "POLICY", decision: "REJECT" });
    expect(bad.decisions[0]!.rationale).toMatch(/pierde ganadores.*más perdedores/);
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

  it("es determinista (mismos hechos, mismas decisiones)", () => {
    const f = { ...base, proposals: [proposal("a", "APPROVE", "PASS", 80), proposal("b", "REJECT", "REJECT", 30)] };
    expect(planDelegatedDecisions(f)).toEqual(planDelegatedDecisions(structuredClone(f)));
  });
});
