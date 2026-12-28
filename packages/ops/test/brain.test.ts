import { describe, expect, it } from "vitest";
import { BRAIN_POLICY, brainThink, commandPlan, keyResults, learnSkills, type BrainFacts } from "../src/brain.js";
import type { AutopilotPlan } from "../src/autopilot.js";

const NOW = "2026-12-12T10:00:00.000Z";
const facts = (over: Partial<BrainFacts> = {}): BrainFacts => ({
  now: NOW, mode: "SANDBOX", paused: false,
  plan: {
    status: "CONDICIONAL", productId: "p1", name: "Contenedores", evaluationId: "e1", evaluatedAt: "2026-12-01T00:00:00.000Z",
    baseRoi: 0.495, baseProfitEur: 4361, conservativeProfitEur: 3255, paybackDay: 166, rigorStatus: "ATENCION", dataScore: 0.74,
    weakData: [
      { key: "COST", label: "Coste de fábrica", level: "DECLARADO", improve: "Pega cotizaciones." },
      { key: "DUTY", label: "Arancel (código HTS)", level: "DECLARADO", improve: "Confirma el código HTS con un agente de aduanas." },
    ],
    teamReviewed: true, vetoed: false, qualifiedTop5: true, hasReviews: true,
  },
  bench: { qualified: 1, pass: 3, active: 11 },
  suppliers: { quotes: 1, shortlisted: 1, contacted: 0, replied: 1, channel: false },
  missions: { inFlight: false, lastAt: "2026-12-12T01:00:00.000Z", query: "Investiga el nicho de utensilios de cocina en USA y Europa" },
  lastReplanAt: "2026-12-12T07:00:00.000Z",
  reviewMiningAvailable: true,
  spendBlocked: { llm: false, scrapers: false },
  memory: [],
  ...over,
});

describe("Cerebro", () => {
  it("measures the objective as weighted key results (weights sum 100)", () => {
    const krs = keyResults(facts());
    expect(krs.reduce((s, k) => s + k.weight, 0)).toBe(100);
    const get = (k: string) => krs.find((x) => x.key === k)!;
    expect(get("PROFIT").progress).toBe(1); // 49,5 % ≥ 30 %
    expect(get("CANDIDATE").progress).toBe(0.6); // CONDICIONAL
    expect(get("QUOTES").progress).toBe(0.5); // 1 of 2
    expect(get("BENCH").progress).toBeCloseTo(1 / 3, 4);
    expect(get("RISK").progress).toBe(0.6);
  });

  it("finds the bottleneck, commands the departments and leaves to a person what needs a document", () => {
    const t = brainThink(facts());
    expect(t.constraint?.key).toBe("CANDIDATE"); // 20 × 0,4 = 8 points, the biggest gap
    expect(t.progress).toBeGreaterThan(0);
    expect(t.progress).toBeLessThan(100);
    const human = t.orders.filter((o) => o.status === "PERSONA").map((o) => o.key);
    expect(human).toContain("HUMAN:DATA:DUTY");
    expect(human).toContain("HUMAN:QUOTES:CHANNEL");
    // the mission is gated: one every 6 h, the last was 9 h ago → it runs; the re-plan was 3 h ago → it waits
    const byKind = (k: string) => t.orders.find((o) => o.kind === k);
    expect(byKind("MISSION")?.status).toBe("ORDENADA");
    expect(byKind("OUTREACH")?.status).toBe("ORDENADA");
    expect(byKind("REPLAN")?.status ?? "ESPERA").toBe("ESPERA");
    expect(t.thoughts.map((x) => x.stage)).toEqual(["PERCIBE", "DIAGNOSTICA", "RECUERDA", "DECIDE", "ORDENA", "PERSONA"]);
    // deterministic
    expect(brainThink(facts())).toEqual(t);
  });

  it("thinks but does not command while paused", () => {
    const t = brainThink(facts({ paused: true }));
    expect(t.orders.filter((o) => o.status === "ORDENADA")).toHaveLength(0);
  });

  it("learns which orders move their key result (shrunk towards the prior)", () => {
    const memory = [
      { at: "2026-12-12T09:30:00.000Z", progress: { QUOTES: 0.5, BENCH: 0.33 }, executed: [{ kind: "OUTREACH" as const, kr: "QUOTES" as const }, { kind: "MISSION" as const, kr: "BENCH" as const }] },
      { at: "2026-12-12T09:00:00.000Z", progress: { QUOTES: 0, BENCH: 0.33 }, executed: [{ kind: "OUTREACH" as const, kr: "QUOTES" as const }, { kind: "MISSION" as const, kr: "BENCH" as const }] },
    ];
    const skills = learnSkills(memory, { QUOTES: 1, BENCH: 0.33 });
    const outreach = skills.find((s) => s.kind === "OUTREACH")!;
    const mission = skills.find((s) => s.kind === "MISSION")!;
    // outreach: 0 → 0,5 → 1 (2 of 2): (2 + 0,5·3) / (2 + 3) = 0,7 · mission: bench never moved (0 of 2): 1,5 / 5 = 0,3
    expect(outreach).toMatchObject({ tried: 2, improved: 2, rate: 0.7 });
    expect(mission).toMatchObject({ tried: 2, improved: 0, rate: 0.3 });
    // what does not work loses priority: the same gap with a failing mission ranks lower than with no memory
    const fresh = brainThink(facts()).orders.find((o) => o.kind === "MISSION")!.priority;
    const learned = brainThink(facts({ memory })).orders.find((o) => o.kind === "MISSION")!.priority;
    expect(learned).toBeLessThan(fresh);
  });

  it("puts its orders into the autopilot cycle without repeating what is already planned", () => {
    const plan: AutopilotPlan = {
      policyVersion: "x", skipped: null, notes: [], dailyReport: false, localDate: "2026-12-12",
      actions: [
        { kind: "REVIEW", productId: "p9", evaluationId: "e9", name: "Otro", reason: "PASS sin propuesta." },
        { kind: "MISSION", query: "Investiga el nicho de accesorios para mascotas en USA y Europa", theme: 0, reason: "Rotación." },
      ],
    };
    const t = brainThink(facts());
    const { plan: out, commanded } = commandPlan(plan, t);
    expect(out.actions.filter((a) => a.kind === "MISSION")).toHaveLength(1);
    expect(out.actions[0]!.kind).toBe("MISSION");
    expect(out.actions[0]!.brain).toBeTruthy(); // the rotation's mission is now the brain's (tagged, not repeated)
    expect(commanded.length).toBeGreaterThan(0);
    expect(out.actions.some((a) => a.kind === "REVIEW" && a.productId === "p9")).toBe(true);
    expect(commandPlan({ ...plan, skipped: "pausa" }, t).plan.actions).toHaveLength(2);
  });

  it("with no plan, looks for candidates first", () => {
    const t = brainThink(facts({ plan: null, lastReplanAt: null }));
    expect(t.constraint?.key).toBe("CANDIDATE");
    expect(t.orders.filter((o) => o.status === "ORDENADA").map((o) => o.kind).sort()).toEqual(["MISSION", "REPLAN"]);
    expect(BRAIN_POLICY.version).toBe("evolvix-brain-2026.12");
  });
});
