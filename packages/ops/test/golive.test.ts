import { describe, expect, it } from "vitest";
import { assessPreflight, goLivePlan, type GoLiveFacts, type PreflightFacts } from "../src/index.js";

const healthy: PreflightFacts = {
  mode: "LIVE",
  database: { reachable: true, pendingMigrations: [], failedMigrations: [], vector: true },
  redis: { configured: true, reachable: true },
  access: { passwordLength: 20, secretLength: 48 },
  llm: { model: true, credentials: true },
  embeddings: { configured: true },
  publicUrl: "https://os.example.com",
  demoData: { launches: 0 },
};

describe("Puesta en marcha: preflight (F12)", () => {
  it("a healthy LIVE server passes with no warnings", () => {
    const r = assessPreflight(healthy);
    expect(r).toMatchObject({ ok: true, blocking: 0, warnings: 0 });
  });

  it("LIVE refuses an unprotected web, a missing model and pending migrations; names variables only", () => {
    const r = assessPreflight({ ...healthy, access: { passwordLength: 0, secretLength: 10 }, llm: { model: false, credentials: true }, database: { ...healthy.database, pendingMigrations: ["a", "b"] } });
    expect(r.ok).toBe(false);
    expect(r.checks.filter((c) => c.level === "BLOCK").map((c) => c.key)).toEqual(["migrations", "access", "llm"]);
    expect(r.checks.find((c) => c.key === "access")!.fix).toContain("EVOLVIX_ACCESS_PASSWORD");
    expect(r.checks.find((c) => c.key === "access")!.fix).toContain("EVOLVIX_SESSION_SECRET");
    expect(r.checks.find((c) => c.key === "llm")!.fix).toBe("Define EVOLVIX_LLM_MODEL.");
    expect(assessPreflight({ ...healthy, demoData: { launches: 24 } }).checks.find((c) => c.key === "demo-data")).toMatchObject({ level: "WARN" });
  });

  it("SANDBOX: an open web and no Redis are warnings, not blocks; an unreachable database blocks", () => {
    const sandbox = assessPreflight({ ...healthy, mode: "SANDBOX", access: { passwordLength: 0, secretLength: 0 }, redis: { configured: false, reachable: false } });
    expect(sandbox.ok).toBe(true);
    expect(sandbox.checks.filter((c) => c.level === "WARN").map((c) => c.key)).toEqual(["redis", "access", "mode"]);
    const down = assessPreflight({ ...healthy, database: { reachable: false, error: "ECONNREFUSED", pendingMigrations: [], failedMigrations: [], vector: false } });
    expect(down.checks.map((c) => c.key)).not.toContain("migrations");
    expect(down.checks[0]).toMatchObject({ key: "database", level: "BLOCK" });
  });
});

describe("Puesta en marcha: ruta al primer nicho real (F12)", () => {
  const base: GoLiveFacts = {
    preflight: assessPreflight(healthy),
    connections: { ready: ["AMAZON_NA", "ANTHROPIC"], live: ["AMAZON_NA", "ANTHROPIC"] },
    readiness: { verified: 0, total: 9, mismatches: [], checked: 0 },
    niche: null, evaluation: null, agentsRun: 0, decision: null, launch: null, outcomes: 0,
  };

  it("an empty LIVE server: server and keys done, readiness next, the rest pending", () => {
    const p = goLivePlan(base);
    expect(p.steps.map((s) => s.state)).toEqual(["DONE", "DONE", "NEXT", "PENDING", "PENDING", "PENDING", "PENDING", "PENDING", "PENDING"]);
    expect(p.next?.key).toBe("readiness");
  });

  it("a mismatch blocks readiness and points at the capture; SANDBOX leaves the keys step open", () => {
    const p = goLivePlan({ ...base, readiness: { verified: 3, total: 9, mismatches: ["TIKTOK_SHOP"], checked: 5 } });
    expect(p.steps[2]).toMatchObject({ state: "BLOCKED", action: { command: "pnpm ops:readiness --record" } });
    expect(p.steps[3]?.state).toBe("NEXT");
    const s = goLivePlan({ ...base, preflight: assessPreflight({ ...healthy, mode: "SANDBOX" }), connections: { ready: [], live: [] } });
    expect(s.steps[1]).toMatchObject({ state: "NEXT", detail: "Estás en SANDBOX." });
  });

  it("the full route: every step done", () => {
    const p = goLivePlan({
      ...base,
      readiness: { verified: 9, total: 9, mismatches: [], checked: 9 },
      niche: { id: "n1", name: "Organizadores de cocina", hasXray: true },
      evaluation: { id: "e1", productName: "Organizador", verdict: "PASS" },
      agentsRun: 6, decision: { decision: "APPROVE" },
      launch: { productName: "Organizador", marketplace: "AMAZON_US", readings: 2 }, outcomes: 1,
    });
    expect(p.done).toBe(9);
    expect(p.next).toBeNull();
  });
});
