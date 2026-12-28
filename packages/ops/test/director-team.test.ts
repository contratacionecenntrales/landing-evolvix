import { describe, expect, it } from "vitest";
import { DEFAULT_POLICY, SILICONE_CONTAINERS, NECK_FAN } from "@evolvix/gatekeeper";
import { AUTOPILOT_POLICY, planAutopilotCycle, type AutopilotFacts } from "../src/autopilot.js";
import { DIRECTOR_POLICY, directorPlan, planProject, type DirectorCandidate } from "../src/director.js";
import { directorMissionQuery, directorOrders, directorTeam, teamVerdict, type TeamFacts } from "../src/director-team.js";

const NOW = "2026-12-10T09:00:00.000Z";
const chosen = { productId: "p1", evaluationId: "e1", name: "Contenedores plegables", category: "Home & Kitchen > Storage" };
const ORG = [
  "JARVIS", "PROJECT_DIRECTOR", "HEAD_MARKET_INTEL", "HEAD_PRODUCT_SUPPLY", "HEAD_GROWTH", "HEAD_PLATFORM",
  "SCOUT_TIKTOK", "SCOUT_META", "SCOUT_FACTORY", "SCOUT_ARBITRAGE", "HUNTER", "SOURCING", "CFO", "COMPLIANCE", "LISTING", "MEDIA_BUYER",
  "WINNERS_ANALYST", "BRAND_ARCHITECT", "PLATFORM_AUDITOR", "COMPETITION_WATCH",
].map((key) => ({ key, name: key, level: key === "JARVIS" ? 3 : key.startsWith("HEAD") || key === "PROJECT_DIRECTOR" ? 2 : 1, department: "X", reportsTo: null }));

describe("Director de Proyecto · el equipo", () => {
  it("a REJECT from Jarvis, a NO_GO brief or a NO_GO agent is a veto; no proposal = not reviewed", () => {
    expect(teamVerdict({ proposal: null, briefs: [], agents: [] })).toEqual({ reviewed: false, vetoed: false, reasons: [], proposal: null });
    const ok = teamVerdict({ proposal: { type: "APPROVE", rationale: "PASS y todos GO", at: NOW }, briefs: [{ managerKey: "HEAD_GROWTH", recommendation: "GO", headline: "Listo" }], agents: [{ agent: "CFO", recommendation: "GO", summary: "Margen 36 %" }] });
    expect(ok).toMatchObject({ reviewed: true, vetoed: false, proposal: "APPROVE" });
    const veto = teamVerdict({ proposal: { type: "HOLD", rationale: null, at: NOW }, briefs: [{ managerKey: "HEAD_PRODUCT_SUPPLY", recommendation: "NO_GO", headline: "Compliance veta: falta LFGB" }], agents: [{ agent: "COMPLIANCE", recommendation: "NO_GO", summary: "Sin certificado LFGB" }] });
    expect(veto.vetoed).toBe(true);
    expect(veto.reasons).toEqual([expect.stringMatching(/Head of Product & Supply Chain: Compliance veta/), expect.stringMatching(/Agente COMPLIANCE: Sin certificado/)]);
  });

  it("orders a full-team review of a new evaluation and again every few days, and a scouts' mission on its market", () => {
    const fresh = directorOrders({ now: NOW, mode: "SANDBOX", chosen, lastReviewAt: null, lastMissionAt: null });
    expect(fresh.review).toMatchObject({ evaluationId: "e1", reason: expect.stringMatching(/aún no ha revisado/) });
    // SANDBOX answers only the recorded niches: Home & Kitchen → the kitchen niche
    expect(fresh.mission?.query).toBe(DIRECTOR_POLICY.team.sandboxMissionByCategory["Home & Kitchen"]);
    const recent = directorOrders({ now: NOW, mode: "SANDBOX", chosen, lastReviewAt: "2026-12-09T09:00:00.000Z", lastMissionAt: "2026-12-10T01:00:00.000Z" });
    expect(recent.review).toBeNull();
    expect(recent.mission).toBeNull();
    const old = directorOrders({ now: NOW, mode: "SANDBOX", chosen, lastReviewAt: "2026-12-06T09:00:00.000Z", lastMissionAt: "2026-12-09T08:00:00.000Z" });
    expect(old.review?.reason).toMatch(/más de 3 días/);
    expect(old.mission).not.toBeNull();
    // LIVE asks the scouts about the product itself; a SANDBOX category without recordings has no mission (said, not invented)
    expect(directorMissionQuery(chosen, "LIVE")).toBe("Investiga Contenedores plegables en USA y Europa");
    expect(directorMissionQuery({ name: "Silla", category: "Office Products" }, "SANDBOX")).toBeNull();
    expect(directorOrders({ now: NOW, mode: "SANDBOX", chosen: null, lastReviewAt: null, lastMissionAt: null })).toMatchObject({ review: null, mission: null });
  });

  it("the autopilot runs the Director's orders first, within its caps, and never two missions at once", () => {
    const orders = directorOrders({ now: NOW, mode: "SANDBOX", chosen, lastReviewAt: null, lastMissionAt: null });
    const base: AutopilotFacts = {
      now: NOW, mode: "SANDBOX", paused: false, themes: [...AUTOPILOT_POLICY.defaultThemes], cycleRunning: false, autopilotMissions: 0,
      lastMissionAt: "2026-12-10T05:00:00.000Z", missionInFlight: false, reviewsLast24h: 0, lastReportDate: "2026-12-10",
      products: [
        { productId: "p2", name: "Otro", stage: "REVIEW", evaluationId: "e2", verdict: "PASS", totalScore: 90, evaluatedAt: "2026-12-09T09:00:00.000Z", reEvaluable: true, proposed: false, decided: false },
        { productId: "p1", name: chosen.name, stage: "REVIEW", evaluationId: "e1", verdict: "PASS", totalScore: 79, evaluatedAt: "2026-12-09T09:00:00.000Z", reEvaluable: true, proposed: false, decided: false },
      ],
      director: orders,
    };
    const plan = planAutopilotCycle(base);
    // the theme mission is not due (5 h ago): the Director's mission takes the slot
    expect(plan.actions[0]).toMatchObject({ kind: "MISSION", director: true, theme: -1 });
    const reviews = plan.actions.filter((a) => a.kind === "REVIEW");
    // the Director's product first (although p2 scores higher), then one more within the cap of 2 per cycle; never the same twice
    expect(reviews.map((a) => a.kind === "REVIEW" && a.evaluationId)).toEqual(["e1", "e2"]);
    expect(reviews[0]).toMatchObject({ director: true });
    // a theme mission due this cycle → the Director's mission waits; a mission in flight → waits
    expect(planAutopilotCycle({ ...base, lastMissionAt: null }).actions.filter((a) => a.kind === "MISSION")).toEqual([expect.objectContaining({ theme: 0 })]);
    expect(planAutopilotCycle({ ...base, missionInFlight: true }).actions.some((a) => a.kind === "MISSION")).toBe(false);
    // the AI cap stops the Director's review too (it says so)
    const capped = planAutopilotCycle({ ...base, spendBlocked: { llm: true, scrapers: false } });
    expect(capped.actions.some((a) => a.kind === "REVIEW")).toBe(false);
    expect(capped.notes.join(" ")).toMatch(/revisión que encargó el Director espera/);
  });

  it("a vetoed product is never the chosen one while another can be planned; an unreviewed one is conditional", () => {
    const c = (id: string, input = SILICONE_CONTAINERS, over: Partial<DirectorCandidate> = {}): DirectorCandidate => ({
      productId: id, name: id, category: input.product.category, stage: "REVIEW", input: { ...input, sourcing: { ...input.sourcing, moq: 300 } },
      totalScore: 80, verdict: "PASS", robustness: 0.9, priceCushion: 0.2, costCushion: 0.3, weakestMetric: null, duplicate: false, topGate: null, ...over,
    });
    const reviewed = { reviewed: true, vetoed: false, reasons: [], proposal: "APPROVE" as const };
    const vetoed = { reviewed: true, vetoed: true, reasons: ["Agente COMPLIANCE: sin LFGB"], proposal: "REJECT" as const };
    const inp = (candidates: DirectorCandidate[]) => ({ date: "2026-12-10", budget: { productEur: 6000, ppcCapEur: null, includeLaunchExtras: true }, receivingDays: DEFAULT_POLICY.leadTime.receivingDays, candidates });
    const p = directorPlan(inp([c("best", SILICONE_CONTAINERS, { team: vetoed }), c("alt", SILICONE_CONTAINERS, { team: reviewed })]));
    expect(p.chosen?.productId).toBe("alt");
    expect(p.alternatives[0]).toMatchObject({ productId: "best", reason: expect.stringMatching(/Vetado por el equipo/) });
    const only = directorPlan(inp([c("best", SILICONE_CONTAINERS, { team: vetoed })]));
    expect(only.status).toBe("ESPERAR");
    expect(only.headline).toMatch(/el equipo veta/);
    const pending = directorPlan(inp([c("best", SILICONE_CONTAINERS, { team: { reviewed: false, vetoed: false, reasons: [], proposal: null } })]));
    expect(pending.status).toBe("CONDICIONAL");
    expect(pending.chosen!.conditions.join(" ")).toMatch(/aún no ha revisado/);
  });

  it("the roster: every node says what it does for the project (done, ordered, vetoes, watching)", () => {
    const orders = directorOrders({ now: NOW, mode: "SANDBOX", chosen, lastReviewAt: null, lastMissionAt: null });
    const f: TeamFacts = {
      now: NOW, org: ORG, product: { productId: "p1", name: chosen.name, evaluationId: "e1" },
      agentRuns: [{ agent: "CFO", runId: "r1", status: "SUCCEEDED", recommendation: "GO", summary: "Margen 36 %", at: NOW }, { agent: "COMPLIANCE", runId: "r2", status: "SUCCEEDED", recommendation: "NO_GO", summary: "Sin LFGB", at: NOW }],
      jarvis: null, mission: { missionId: "m1", at: NOW, status: "RUNNING", tasks: [{ agentKey: "SCOUT_TIKTOK", status: "SUCCEEDED", message: "12 productos" }, { agentKey: "SCOUT_META", status: "RUNNING", message: null }], opportunities: 0 },
      top5: { date: "2026-12-10", picked: true, gate: null }, brand: null, openImprovements: 4, productAlerts: 1, plan: { status: "CONDICIONAL", at: NOW }, orders,
    };
    const t = directorTeam(f);
    const by = (k: string) => t.members.find((m) => m.key === k)!;
    expect(t.members).toHaveLength(20);
    expect(by("CFO")).toMatchObject({ status: "HECHO", verdict: "adelante", href: "/agentes/r1" });
    expect(by("COMPLIANCE").status).toBe("VETA");
    expect(by("JARVIS")).toMatchObject({ status: "ENCARGADO", note: expect.stringMatching(/encargada por el Director/) });
    expect(by("LISTING").status).toBe("ENCARGADO");
    expect(by("SCOUT_TIKTOK").status).toBe("HECHO");
    expect(by("SCOUT_META").status).toBe("EN_CURSO");
    expect(by("HEAD_MARKET_INTEL").status).toBe("EN_CURSO");
    expect(by("WINNERS_ANALYST")).toMatchObject({ status: "HECHO", verdict: "en el Top 5" });
    expect(by("COMPETITION_WATCH").note).toMatch(/1 alerta/);
    expect(by("PROJECT_DIRECTOR").note).toMatch(/encarga la revisión completa/);
    expect(t.verdict.vetoed).toBe(true);
    expect(t.summary).toMatch(/El equipo veta/);
    expect(t.working).toBe(20);
    // same facts, same roster
    expect(directorTeam(f)).toEqual(t);
    expect(directorTeam({ ...f, product: null }).members.every((m) => m.status === "EN_ESPERA")).toBe(true);
  });

  it("the launch desk joins the team: its heads and agents say whether the plan is in order, and one specialist per sector", () => {
    const cand: DirectorCandidate = { productId: "p1", name: "Contenedores", category: SILICONE_CONTAINERS.product.category, stage: "REVIEW",
      input: { ...SILICONE_CONTAINERS, sourcing: { ...SILICONE_CONTAINERS.sourcing, moq: 500 } }, totalScore: 80, verdict: "PASS", robustness: 0.9,
      priceCushion: 0.2, costCushion: 0.3, weakestMetric: null, duplicate: false, topGate: null };
    const plan = planProject(cand, { date: "2026-12-10", budget: { productEur: 6000, ppcCapEur: null, includeLaunchExtras: true }, receivingDays: DEFAULT_POLICY.leadTime.receivingDays, candidates: [cand] });
    const deskOrg = ["HEAD_IMPORT", "HEAD_LEGAL", "HEAD_TAX", "HEAD_SECTORS", "TARIFF_AGENT", "CUSTOMS_AGENT", "PURCHASING_AGENT", "TRADEMARK_AGENT", "TAX_AGENT"]
      .map((key) => ({ key, name: key, level: key.startsWith("HEAD") ? 2 : 1, department: "IMPORT", reportsTo: "PROJECT_DIRECTOR" }));
    const f: TeamFacts = {
      now: NOW, org: [...ORG, ...deskOrg], product: { productId: "p1", name: "Contenedores", evaluationId: "e1" }, agentRuns: [], jarvis: null, mission: null,
      top5: null, brand: null, openImprovements: 0, productAlerts: 0, plan: { status: "CONDICIONAL", at: NOW }, orders: { review: null, mission: null, notes: [] }, desk: plan.desk,
    };
    const t = directorTeam(f);
    expect(t.members).toHaveLength(20 + 9 + plan.desk.specialists.length);
    const by = (k: string) => t.members.find((m) => m.key === k)!;
    expect(by("TARIFF_AGENT")).toMatchObject({ status: "HECHO", verdict: "en orden", href: "/director#mesa" });
    expect(by("TRADEMARK_AGENT")).toMatchObject({ status: "HECHO", verdict: "a vigilar" });
    const sp = plan.desk.specialists[0]!;
    expect(by(sp.key)).toMatchObject({ department: "SECTORS", reportsTo: "HEAD_SECTORS" });
    // without a plan the desk waits
    expect(directorTeam({ ...f, desk: null }).members.find((m) => m.key === "HEAD_TAX")!.status).toBe("EN_ESPERA");
  });
});
