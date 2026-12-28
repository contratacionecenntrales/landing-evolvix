import { routeMessage } from "@evolvix/jarvis";
import { describe, expect, it } from "vitest";
import {
  AUTOPILOT_POLICY, autopilotReport, automationCatalog, ceoInbox, localClock, planAutopilotCycle,
  type AutopilotFacts, type AutopilotProductFact, type InboxFacts,
} from "../src/autopilot.js";

const NOW = "2026-12-08T09:00:00.000Z"; // 10:00 in Madrid
const product = (o: Partial<AutopilotProductFact> & { productId: string }): AutopilotProductFact => ({
  name: o.productId, stage: "REVIEW", evaluationId: `ev-${o.productId}`, verdict: "PASS", totalScore: 75,
  evaluatedAt: "2026-12-07T09:00:00.000Z", reEvaluable: true, proposed: false, decided: false, ...o,
});
const facts = (o: Partial<AutopilotFacts> = {}): AutopilotFacts => ({
  now: NOW, mode: "SANDBOX", paused: false, themes: [...AUTOPILOT_POLICY.defaultThemes], cycleRunning: false,
  autopilotMissions: 0, lastMissionAt: null, missionInFlight: false, reviewsLast24h: 0, products: [], lastReportDate: null, ...o,
});

describe("planAutopilotCycle", () => {
  it("does nothing while paused or while another cycle runs", () => {
    expect(planAutopilotCycle(facts({ paused: true }))).toMatchObject({ skipped: expect.stringMatching(/pausa/), actions: [], dailyReport: false });
    expect(planAutopilotCycle(facts({ cycleRunning: true })).skipped).toMatch(/sigue en marcha/);
  });

  it("rotates the research themes and launches one mission every 12 h", () => {
    const first = planAutopilotCycle(facts());
    expect(first.actions).toEqual([expect.objectContaining({ kind: "MISSION", theme: 0, query: AUTOPILOT_POLICY.defaultThemes[0] })]);
    // 3 missions so far → theme 3 % 2 = 1; the last one 13 h ago
    const later = planAutopilotCycle(facts({ autopilotMissions: 3, lastMissionAt: "2026-12-07T20:00:00.000Z" }));
    expect(later.actions[0]).toMatchObject({ kind: "MISSION", theme: 1 });
    // 11 h ago: not yet
    const early = planAutopilotCycle(facts({ autopilotMissions: 3, lastMissionAt: "2026-12-07T22:00:00.000Z" }));
    expect(early.actions).toEqual([]);
    expect(early.notes.join(" ")).toMatch(/una cada 12 h/);
    // a mission in flight waits; no themes → a note, never an invented query
    expect(planAutopilotCycle(facts({ missionInFlight: true })).actions).toEqual([]);
    expect(planAutopilotCycle(facts({ themes: ["  "] })).notes.join(" ")).toMatch(/Sin temas/);
  });

  it("mejora 8 · stops missions and reviews when today's spend cap is reached, the rest keeps going", () => {
    const products = [product({ productId: "p80", totalScore: 80 }), product({ productId: "old", evaluatedAt: "2026-11-01T00:00:00.000Z", proposed: true })];
    const capped = planAutopilotCycle(facts({ products, spendBlocked: { llm: true, scrapers: true } }));
    expect(capped.actions.map((a) => a.kind)).toEqual(["REEVALUATE"]);
    expect(capped.notes.join(" ")).toMatch(/Tope diario de scrapers/);
    expect(capped.notes.join(" ")).toMatch(/Tope diario de la IA alcanzado: 1 producto/);
    const free = planAutopilotCycle(facts({ products, spendBlocked: { llm: false, scrapers: false } }));
    expect(free.actions.map((a) => a.kind)).toEqual(["MISSION", "REEVALUATE", "REVIEW"]);
  });

  it("mejora 3 · mines competitors' reviews for products without M08 data, one per cycle, and holds Jarvis a cycle", () => {
    const products = [product({ productId: "a", totalScore: 80 }), product({ productId: "b", totalScore: 70 })];
    const reviewMining = [{ productId: "a", evaluationId: "ev-a", name: "a" }, { productId: "b", evaluationId: "ev-b", name: "b" }];
    const plan = planAutopilotCycle(facts({ lastMissionAt: NOW, products, reviewMining }));
    expect(plan.actions.map((a) => `${a.kind}:${"productId" in a ? a.productId : ""}`)).toEqual(["MINE_REVIEWS:a", "REVIEW:b"]);
    expect(plan.notes.join(" ")).toMatch(/1 producto\(s\) más esperan las reseñas/);
    const capped = planAutopilotCycle(facts({ lastMissionAt: NOW, products, reviewMining, spendBlocked: { llm: false, scrapers: true } }));
    expect(capped.actions.some((a) => a.kind === "MINE_REVIEWS")).toBe(false);
    expect(capped.notes.join(" ")).toMatch(/esperan las reseñas de la competencia/);
  });

  it("re-evaluates old evaluations of active products only, oldest first, capped", () => {
    const old = (id: string, day: string, extra: Partial<AutopilotProductFact> = {}) => product({ productId: id, evaluatedAt: `2026-11-${day}T00:00:00.000Z`, ...extra });
    const plan = planAutopilotCycle(facts({
      lastMissionAt: NOW,
      products: [
        old("b", "20"), old("a", "10"),
        old("approved", "01", { stage: "APPROVED" }), old("rejected", "01", { stage: "REJECTED" }),
        old("no-input", "01", { reEvaluable: false }),
        product({ productId: "fresh" , proposed: true }),
      ],
    }));
    expect(plan.actions.filter((a) => a.kind === "REEVALUATE").map((a) => a.kind === "REEVALUATE" && a.productId)).toEqual(["a", "b"]);
    const many = Array.from({ length: 12 }, (_, i) => old(`p${String(i).padStart(2, "0")}`, "01"));
    const capped = planAutopilotCycle(facts({ lastMissionAt: NOW, products: many }));
    expect(capped.actions.filter((a) => a.kind === "REEVALUATE")).toHaveLength(AUTOPILOT_POLICY.maxReevaluationsPerCycle);
    expect(capped.notes.join(" ")).toMatch(/2 evaluación/);
  });

  it("asks Jarvis to review PASS/REVIEW products without proposal or decision, best first, within the budgets", () => {
    const products = [
      product({ productId: "p60", totalScore: 60, verdict: "REVIEW" }),
      product({ productId: "p80", totalScore: 80 }),
      product({ productId: "p70", totalScore: 70 }),
      product({ productId: "rej", totalScore: 40, verdict: "REJECT" }),
      product({ productId: "done", totalScore: 90, proposed: true }),
      product({ productId: "ceo", totalScore: 95, decided: true }),
      // re-evaluated in this cycle: waits for the fresh evaluation
      product({ productId: "old", totalScore: 99, evaluatedAt: "2026-11-01T00:00:00.000Z" }),
    ];
    const plan = planAutopilotCycle(facts({ lastMissionAt: NOW, products }));
    const reviews = plan.actions.filter((a) => a.kind === "REVIEW").map((a) => a.kind === "REVIEW" && a.productId);
    expect(reviews).toEqual(["p80", "p70"]);
    expect(plan.notes.join(" ")).toMatch(/1 producto\(s\) más esperan/);
    const capped = planAutopilotCycle(facts({ lastMissionAt: NOW, products, reviewsLast24h: AUTOPILOT_POLICY.maxReviewsPerDay }));
    expect(capped.actions.filter((a) => a.kind === "REVIEW")).toEqual([]);
    expect(capped.notes.join(" ")).toMatch(/Tope diario/);
    expect(planAutopilotCycle(facts({ lastMissionAt: NOW, products, reviewsLast24h: AUTOPILOT_POLICY.maxReviewsPerDay - 1 })).actions.filter((a) => a.kind === "REVIEW")).toHaveLength(1);
  });

  it("sends the daily report once per local day from the report hour (Madrid)", () => {
    expect(localClock("2026-12-08T05:30:00.000Z", "Europe/Madrid")).toEqual({ date: "2026-12-08", hour: 6 });
    expect(localClock("2026-12-07T23:30:00.000Z", "Europe/Madrid")).toEqual({ date: "2026-12-08", hour: 0 });
    expect(planAutopilotCycle(facts({ now: "2026-12-08T05:30:00.000Z" })).dailyReport).toBe(false);
    expect(planAutopilotCycle(facts()).dailyReport).toBe(true);
    expect(planAutopilotCycle(facts({ lastReportDate: "2026-12-08" })).dailyReport).toBe(false);
  });

  it("F17 · plans the Top 5 and brand plans once per local day from 06:00 (Madrid), after the re-evaluations", () => {
    const kinds = (p: ReturnType<typeof planAutopilotCycle>) => p.actions.map((a) => a.kind);
    expect(kinds(planAutopilotCycle(facts({ lastMissionAt: NOW })))).toEqual([]); // the runtime did not ask (F15 facts)
    expect(planAutopilotCycle(facts({ lastMissionAt: NOW, lastWinnersDate: "2026-12-07" })).actions).toEqual([{ kind: "WINNERS", date: "2026-12-08", reason: expect.stringMatching(/Analista Top 5/) }]);
    const done = planAutopilotCycle(facts({ lastMissionAt: NOW, lastWinnersDate: "2026-12-08" }));
    expect(done.actions).toEqual([]);
    expect(done.notes.join(" ")).toMatch(/ya calculados/);
    // 04:30 in Madrid: not yet
    const early = planAutopilotCycle(facts({ now: "2026-12-08T03:30:00.000Z", lastMissionAt: "2026-12-08T03:00:00.000Z", lastWinnersDate: null }));
    expect(kinds(early)).toEqual([]);
    expect(early.notes.join(" ")).toMatch(/a partir de las 06:00/);
    // order: mission, re-evaluations, Top 5, then Jarvis reviews (they read today's evaluations)
    const all = planAutopilotCycle(facts({
      lastWinnersDate: null,
      products: [product({ productId: "old", evaluatedAt: "2026-11-01T00:00:00.000Z" }), product({ productId: "fresh", verdict: "PASS", totalScore: 80 })],
    }));
    expect(kinds(all)).toEqual(["MISSION", "REEVALUATE", "WINNERS", "REVIEW"]);
  });

  it("is deterministic", () => {
    const f = facts({ products: [product({ productId: "x" }), product({ productId: "y", evaluatedAt: "2026-10-01T00:00:00.000Z" })] });
    expect(planAutopilotCycle(f)).toEqual(planAutopilotCycle(structuredClone(f)));
  });

  it("the review order puts the six department agents to work", () => {
    expect(routeMessage(AUTOPILOT_POLICY.reviewMessage).agents.sort()).toEqual(["CFO", "COMPLIANCE", "HUNTER", "LISTING", "MEDIA_BUYER", "SOURCING"]);
    expect(routeMessage(AUTOPILOT_POLICY.reviewMessage).intents).not.toContain("MISSION");
  });
});

describe("ceoInbox", () => {
  const inbox: InboxFacts = {
    proposals: [
      { productId: "p1", name: "Ventilador", evaluationId: "e1", type: "HOLD", rationale: "REVIEW", score: 62, at: NOW },
      { productId: "p2", name: "Contenedores", evaluationId: "e2", type: "APPROVE", rationale: "PASS", score: 81, at: NOW },
    ],
    opportunities: [{ missionId: "m1", key: "o1", name: "Fuente para gatos", score: 0.77, at: NOW }], // screening score in [0, 1]
    approved: [{ productId: "p3", name: "Organizador", stage: "APPROVED", at: NOW }],
    calibrationPending: { id: "c1", version: "evolvix-2026.12-cal.ab12", at: NOW },
    awaitingTacos: [{ trackingId: "t1", product: "Contenedores", marketplace: "AMAZON_US", at: NOW }],
  };

  it("puts money and irreversible decisions first, each with why only the CEO can take it", () => {
    const items = ceoInbox(inbox);
    expect(items.map((i) => i.kind)).toEqual(["APPROVE_PRODUCT", "APPROVE_PRODUCT", "ORDER_INVENTORY", "POLICY_CHANGE", "VALIDATE_OPPORTUNITY", "CONFIRM_RESULT"]);
    expect(items[0]!.key).toBe("product:e2"); // APPROVE before HOLD
    expect(items.every((i) => i.why.length > 10 && i.href.startsWith("/"))).toBe(true);
    expect(items.find((i) => i.kind === "ORDER_INVENTORY")!.why).toMatch(/nunca/);
    expect(ceoInbox({ proposals: [], opportunities: [], approved: [], calibrationPending: null, awaitingTacos: [] })).toEqual([]);
  });

  it("asks for the Xray of the niches opened from swarm opportunities, and shows the screening score over 100", () => {
    const items = ceoInbox({ ...inbox, nichesAwaitingData: [{ projectId: "n1", name: "Radar · Fuente para gatos", at: NOW }] });
    const data = items.find((i) => i.kind === "PROVIDE_DATA")!;
    expect(data).toMatchObject({ key: "niche-data:n1", href: "/nichos/n1" });
    expect(data.title).toMatch(/Xray/);
    expect(data.why).toMatch(/Helium 10/);
    expect(items.find((i) => i.kind === "VALIDATE_OPPORTUNITY")!.detail).toMatch(/77\/100/);
  });

  it("the daily report sums the cycles and lists the decisions waiting", () => {
    const r = autopilotReport("2026-12-08", [
      { status: "SUCCEEDED", startedAt: NOW, missions: 1, reevaluations: 2, reviews: 2, failed: 0 },
      { status: "PARTIAL", startedAt: NOW, missions: 0, reevaluations: 0, reviews: 1, failed: 1 },
    ], ceoInbox(inbox));
    expect(r).toMatchObject({ cycles: 2, missions: 1, reevaluations: 2, reviews: 3, failed: 1, inbox: 6 });
    expect(r.lines[0]).toMatch(/1 paso\(s\) fallido/);
    expect(r.lines).toContain("• … y 1 más en Configuración.");
  });
});

describe("automationCatalog", () => {
  it("lists every automatic task; only the autopilot is paused by the switch", () => {
    const c = automationCatalog({ improveEveryMinutes: 15, sweepEveryMinutes: 5, codeAgentCron: "11 */6 * * *" });
    expect(c.map((e) => e.key)).toEqual(["autopilot", "squads", "maintenance", "winners", "briefing", "sync", "study", "portfolio-watch", "launch-sales", "improvement", "sweep", "code-agent"]);
    expect(c.filter((e) => e.pausable).map((e) => e.key)).toEqual(["autopilot", "squads", "winners"]);
    expect(c.find((e) => e.key === "code-agent")).toMatchObject({ where: "Claude Code", timezone: "UTC" });
  });
});
