import { describe, expect, it } from "vitest";
import { auditImprovements, improvementDigest, reconcileImprovements, type ImprovementFacts } from "../src/improvement.js";

const NOW = "2026-12-08T10:00:00.000Z";
const empty: ImprovementFacts = {
  mode: "SANDBOX", now: NOW, agents: [], swarm: [], readiness: [], forecast: null, calibrationPending: null,
  alerts: { recurring: [], openCritical: [] }, jobs: [],
  evaluations: { latest: 0, missingByMetric: {}, stale: [] },
  sales: { notReady: [], awaitingTacos: [] },
};

describe("auditImprovements (F14)", () => {
  it("a healthy system has nothing to improve", () => {
    const facts: ImprovementFacts = {
      ...empty,
      agents: [{ agent: "CFO", total: 10, failed: 1 }],
      swarm: [{ agentKey: "TIKTOK_SPY", total: 8, failed: 1, contractFailures: 0 }],
      readiness: [{ key: "AMAZON_NA", status: "READY", summary: "ok", checkedAt: NOW }],
      jobs: [{ kind: "MARKETPLACE_SYNC", total: 20, failed: 2 }],
      evaluations: { latest: 10, missingByMetric: { M04_SEASONALITY: 2 }, stale: [] },
    };
    expect(auditImprovements(facts)).toEqual([]);
    expect(improvementDigest([])).toMatch(/Sin mejoras pendientes/);
  });

  it("finds failing agents, contract breaches, mismatches and failing jobs, ordered by priority", () => {
    const facts: ImprovementFacts = {
      ...empty,
      agents: [{ agent: "SOURCING", total: 4, failed: 3, topError: "timeout" }, { agent: "CFO", total: 2, failed: 2 }],
      swarm: [{ agentKey: "META_SPY", total: 5, failed: 2, contractFailures: 2, topError: "Contrato de datos: price 40 %" }],
      readiness: [{ key: "TIKTOK_SHOP", status: "MISMATCH", summary: "Tarifas sin mapear", checkedAt: NOW }],
      jobs: [{ kind: "LAUNCH_SALES", total: 5, failed: 1, lastError: "403" }],
    };
    const f = auditImprovements(facts);
    // CFO: 2 runs < minRuns (noise) · LAUNCH_SALES: 1/5 = 20 % → MEDIUM
    expect(f.map((x) => x.key)).toEqual(["agent-failures:SOURCING", "readiness:TIKTOK_SHOP", "swarm-contract:META_SPY", "job-failures:LAUNCH_SALES"]);
    // priority = base + magnitude × 29: SOURCING 70 + 0,75 × 29 = 91,75 → 92 · META 70 + 0,4 × 29 = 81,6 → 82 · mismatch 70 + 14,5 → 85 · job 45 + 5,8 → 51
    expect(f.map((x) => x.priority)).toEqual([92, 85, 82, 51]);
    expect(f[0]).toMatchObject({ kind: "CODE", severity: "HIGH", evidence: { runs: 4, failed: 3, rate: 0.75, topError: "timeout" } });
    expect(f[2]).toMatchObject({ rule: "SWARM_CONTRACT", href: "/conexiones" });
  });

  it("turns optimistic forecasts into policy or data findings (only with enough mature launches)", () => {
    const bias = { netMargin: -0.07, roi: -0.05, price: -0.06, acos: 0.02, returnRate: 0.05, landed: null };
    expect(auditImprovements({ ...empty, forecast: { calibrationId: "c1", mature: 4, bias } })).toEqual([]);
    const f = auditImprovements({ ...empty, forecast: { calibrationId: "c1", mature: 12, bias } });
    expect(f.map((x) => `${x.key}:${x.kind}:${x.severity}`).sort()).toEqual([
      "forecast:netMargin:POLICY:HIGH",   // −7 pp vs −3 pp → ×2,33
      "forecast:price:DATA:MEDIUM",       // −6 % vs −5 % → ×1,2
      "forecast:returnRate:DATA:HIGH",    // +5 pp vs +2 pp → ×2,5
    ]);
    expect(f.find((x) => x.key === "forecast:netMargin")!.title).toBe("La previsión de margen neto es optimista en 7,0 pp");
  });

  it("missing data patterns, stale evaluations, waiting decisions and recurring alerts", () => {
    const facts: ImprovementFacts = {
      ...empty,
      evaluations: {
        latest: 10, missingByMetric: { M04_SEASONALITY: 7, M08_DIFFERENTIATION: 3, M09_ACQUISITION_COST: 2 },
        stale: [{ productId: "p1", name: "Ventilador", stage: "REVIEW", evaluatedAt: "2026-10-01T00:00:00.000Z" }],
      },
      calibrationPending: { id: "cal", createdAt: "2026-11-20T10:00:00.000Z" },
      sales: {
        notReady: [{ trackingId: "t1", product: "Contenedores", marketplace: "TIKTOK_US", status: "INCOMPLETE", reason: "Sin ventas" }],
        awaitingTacos: [{ trackingId: "t2", product: "Ventilador", marketplace: "AMAZON_US", readAt: "2026-12-06T00:00:00.000Z" }],
      },
      alerts: {
        recurring: [
          { key: "PRICE_DROP:p1", kind: "PRICE_DROP", title: "Caída de precio", occurrences: 4 }, { key: "x", kind: "BSR", title: "BSR", occurrences: 2 },
          // a state alert seen by 33 syncs in a row is one condition that stays, not a cause that comes back
          { key: "AMAZON_RETAIL:p1", kind: "AMAZON_RETAIL", title: "Amazon Retail vende", occurrences: 33, stateful: true, episodes: 1 },
          { key: "UNDERCUT:p2", kind: "UNDERCUT", title: "Precio por debajo", occurrences: 5, stateful: true, episodes: 3 },
        ],
        openCritical: [{ key: "a", kind: "AMAZON_RETAIL", title: "Amazon vende", firstSeenAt: "2026-11-25T00:00:00.000Z" }],
      },
    };
    const keys = auditImprovements(facts).map((x) => x.key).sort();
    expect(keys).toEqual([
      "alert-recurring:PRICE_DROP:p1", "alert-recurring:UNDERCUT:p2", "alerts:critical-unattended", "decision:calibration",
      "missing-data:M04_SEASONALITY", "missing-data:M08_DIFFERENTIATION", "pipeline:stale-evaluations", "sales:t1",
    ]); // the TACoS reading waited 2 days (< 7): not yet
  });

  it("is deterministic", () => {
    const facts: ImprovementFacts = { ...empty, agents: [{ agent: "A", total: 5, failed: 5 }, { agent: "B", total: 5, failed: 5 }] };
    expect(auditImprovements(facts)).toEqual(auditImprovements(structuredClone(facts)));
    expect(auditImprovements(facts).map((f) => f.key)).toEqual(["agent-failures:A", "agent-failures:B"]);
  });
});

describe("reconcileImprovements", () => {
  it("creates new, refreshes present (reopening resolved ones) and resolves what disappeared", () => {
    const found = auditImprovements({ ...empty, agents: [{ agent: "A", total: 5, failed: 5 }, { agent: "B", total: 5, failed: 5 }, { agent: "C", total: 5, failed: 5 }] });
    const plan = reconcileImprovements([
      { key: "agent-failures:A", status: "DISMISSED" },
      { key: "agent-failures:B", status: "RESOLVED" },
      { key: "agent-failures:Z", status: "ACCEPTED" },
      { key: "agent-failures:Y", status: "RESOLVED" },
    ], found);
    expect(plan.create.map((f) => f.key)).toEqual(["agent-failures:C"]);
    expect(plan.refresh.map((r) => [r.finding.key, r.reopen])).toEqual([["agent-failures:A", false], ["agent-failures:B", true]]);
    expect(plan.resolve).toEqual(["agent-failures:Z"]);
  });
});
