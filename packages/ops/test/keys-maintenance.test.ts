import { describe, expect, it } from "vitest";
import { credentialCatalog, credentialProblem, isEditableCredential, overlayCredentials } from "../src/credentials.js";
import { maintenancePlan, type MaintenanceConnectionFact, type MaintenanceFacts } from "../src/maintenance.js";
import { squadPlan, SQUADS_POLICY, type SquadFact } from "../src/squads.js";
import { planAutopilotCycle, type AutopilotFacts } from "../src/autopilot.js";
import { commandPlan } from "../src/brain.js";

describe("credentialCatalog (panel de claves)", () => {
  it("offers every connector variable and the settings, never the database, mode, access or vault keys", () => {
    const names = credentialCatalog().map((f) => f.name);
    for (const n of ["OPENAI_API_KEY", "SPAPI_LWA_CLIENT_ID", "SPAPI_REFRESH_TOKEN_NA", "APIFY_TOKEN", "APIFY_TIKTOK_SHOP_ACTOR", "EVOLVIX_LLM_MODEL", "EVOLVIX_OUTREACH_WEBHOOK_URL"]) expect(names).toContain(n);
    for (const n of ["DATABASE_URL", "REDIS_URL", "EVOLVIX_MODE", "EVOLVIX_ACCESS_PASSWORD", "EVOLVIX_SESSION_SECRET", "EVOLVIX_VAULT_KEY"]) {
      expect(names).not.toContain(n);
      expect(isEditableCredential(n)).toBe(false);
    }
    expect(new Set(names).size).toBe(names.length);
    const f = (n: string) => credentialCatalog().find((x) => x.name === n)!;
    expect(f("OPENAI_API_KEY")).toMatchObject({ secret: true, required: true, connection: "OPENAI" });
    expect(f("EVOLVIX_LLM_MODEL").secret).toBe(false);
    expect(f("EVOLVIX_ALERT_WEBHOOK_URL").secret).toBe(true); // a Slack hook is a secret
  });

  it("validates without ever echoing the value", () => {
    expect(credentialProblem("DATABASE_URL", "postgresql://x")).toMatch(/no se puede cambiar/);
    expect(credentialProblem("OPENAI_API_KEY", "   ")).toMatch(/vacío/);
    expect(credentialProblem("OPENAI_API_KEY", "sk-abc\ndef")).toMatch(/saltos de línea/);
    expect(credentialProblem("EVOLVIX_ALERT_WEBHOOK_URL", "http://hooks.example")).toMatch(/https/);
    expect(credentialProblem("EVOLVIX_LLM_PROVIDER", "gemini")).toMatch(/openai o anthropic/);
    expect(credentialProblem("OPENAI_API_KEY", "sk-secret-value")).toBeNull();
    expect(String(credentialProblem("OPENAI_API_KEY", "x".repeat(5000)))).not.toContain("xxxx");
  });

  it("the panel replaces the server's value; without it the server's counts", () => {
    const server = { OPENAI_API_KEY: "server-key", APIFY_TOKEN: "server-apify", DATABASE_URL: "db" };
    const { env, sources } = overlayCredentials(server, { OPENAI_API_KEY: "panel-key", DATABASE_URL: "hacked" });
    expect(env.OPENAI_API_KEY).toBe("panel-key");
    expect(env.APIFY_TOKEN).toBe("server-apify");
    expect(env.DATABASE_URL).toBe("db"); // reserved: the panel never reaches it
    expect(sources).toMatchObject({ OPENAI_API_KEY: "PANEL", APIFY_TOKEN: "SERVIDOR", WALMART_CLIENT_ID: "NINGUNA" });
  });
});

const conn = (over: Partial<MaintenanceConnectionFact>): MaintenanceConnectionFact => ({
  key: "OPENAI", name: "OpenAI", state: "READY", probe: true, readiness: false, changedAt: null, lastProbe: null, lastReadiness: null, ...over,
});
const mf = (connections: MaintenanceConnectionFact[], over: Partial<MaintenanceFacts> = {}): MaintenanceFacts => ({
  now: "2042-05-01T12:00:00.000Z", mode: "LIVE", connections,
  vault: { stored: 1, fromPanel: 1, unreadable: [], keySource: "EVOLVIX_VAULT_KEY", lastAppliedAt: "2042-05-01T11:59:40.000Z" },
  watchers: [], ...over,
});

describe("maintenancePlan (agentes de mantenimiento)", () => {
  it("checks a source right after its keys change, before any routine check", () => {
    const p = maintenancePlan(mf([
      conn({ key: "OPENAI", name: "OpenAI", changedAt: "2042-05-01T11:58:00.000Z", lastProbe: { at: "2042-05-01T10:00:00.000Z", ok: true, detail: "ok" } }),
      conn({ key: "APIFY", name: "Apify", lastProbe: { at: "2042-05-01T02:00:00.000Z", ok: true, detail: "ok" } }), // 10 h ago: routine
      conn({ key: "WALMART", name: "Walmart", lastProbe: { at: "2042-05-01T11:00:00.000Z", ok: true, detail: "ok" } }), // 1 h ago: not due
    ]));
    expect(p.actions.map((a) => `${a.kind}:${a.key}`)).toEqual(["PROBE:OPENAI", "PROBE:APIFY"]);
    expect(p.actions[0]!.reason).toMatch(/cambiaron/);
    expect(p.connections.find((c) => c.key === "OPENAI")!.state).toBe("CAMBIADA");
    expect(p.connections.find((c) => c.key === "WALMART")).toMatchObject({ state: "OK", nextAt: "2042-05-01T17:00:00.000Z" });
  });

  it("retries a failure after an hour, then samples the format once a source answers", () => {
    const p = maintenancePlan(mf([
      conn({ key: "APIFY", name: "Apify", lastProbe: { at: "2042-05-01T10:30:00.000Z", ok: false, detail: "401" } }),
      conn({ key: "AMAZON_NA", name: "SP-API", readiness: true, lastProbe: { at: "2042-05-01T11:00:00.000Z", ok: true, detail: "token" } }),
      conn({ key: "AMAZON_EU", name: "SP-API UE", readiness: true, changedAt: "2042-05-01T09:00:00.000Z",
        lastProbe: { at: "2042-05-01T11:00:00.000Z", ok: true, detail: "token" }, lastReadiness: { at: "2042-04-30T13:00:00.000Z", status: "READY", summary: "ok" } }),
    ]));
    expect(p.actions.map((a) => `${a.kind}:${a.key}`)).toEqual(["PROBE:APIFY", "READINESS:AMAZON_EU", "READINESS:AMAZON_NA"]);
    expect(p.connections.find((c) => c.key === "APIFY")).toMatchObject({ state: "FALLA", detail: "401" });
    expect(p.crew.find((c) => c.key === "MAINT_CONNECTIONS")!.status).toBe("TRABAJANDO");
  });

  it("never touches unconfigured, manual or uncheckable sources, and caps the work per round", () => {
    const many = ["A", "B", "C", "D", "E", "F"].map((k) => conn({ key: k as never, name: k }));
    const p = maintenancePlan(mf([
      ...many, conn({ key: "HELIUM10", name: "H10", state: "MANUAL", probe: false }), conn({ key: "WALMART", name: "W", state: "MISSING" }), conn({ key: "WEBHOOK", name: "Slack", probe: false }),
    ], { vault: { stored: 2, fromPanel: 1, unreadable: ["APIFY_TOKEN"], keySource: "EVOLVIX_VAULT_KEY", lastAppliedAt: null } }));
    expect(p.actions).toHaveLength(4);
    expect(p.actions.every((a) => !["HELIUM10", "WALMART", "WEBHOOK"].includes(a.key))).toBe(true);
    expect(p.notes.join(" ")).toMatch(/2 comprobación\(es\) más/);
    expect(p.notes.join(" ")).toMatch(/APIFY_TOKEN/);
    expect(p.crew.find((c) => c.key === "MAINT_KEYS")!.status).toBe("FALLO");
    expect(p.summary.unconfigured).toBe(1);
  });
});

const sq = (market: string, lastAt: string | null, missions = 0): SquadFact => ({ market: market as never, lastAt, missions, lastStatus: null, lastMissionId: null });
const allSquads = (lastAt: string | null) => SQUADS_POLICY.squads.map((s) => sq(s.market, lastAt));

describe("squadPlan (equipos por mercado)", () => {
  const base = { now: "2042-05-01T12:00:00.000Z", themes: ["mascotas", "cocina", "fitness"], missionInFlight: false, scrapersBlocked: false, otherMissionThisCycle: false };

  it("sends the focus markets first, one squad per cycle, restricted to its market (Portugal looks at amazon.es)", () => {
    const p = squadPlan({ ...base, squads: allSquads(null) });
    expect(p.next).toEqual([{ market: "US", query: "mascotas", scoutMarkets: ["US"], reason: "Equipo de Estados Unidos: primera misión." }]);
    expect(p.squads.find((s) => s.market === "PT")).toMatchObject({ focus: true, everyHours: 2, scoutMarkets: ["ES"], nextTheme: "cocina" });
    expect(p.squads.find((s) => s.market === "IT")!.everyHours).toBe(8);
    const after = squadPlan({ ...base, squads: [sq("US", "2042-05-01T11:30:00.000Z", 1), ...allSquads(null).slice(1)] });
    expect(after.next[0]!.market).toBe("PT");
  });

  it("each squad keeps its own cadence and waits for money and other missions", () => {
    const recent = SQUADS_POLICY.squads.map((s) => sq(s.market, s.market === "DE" ? "2042-05-01T03:00:00.000Z" : "2042-05-01T11:00:00.000Z"));
    expect(squadPlan({ ...base, squads: recent }).next.map((n) => n.market)).toEqual(["DE"]); // 9 h ≥ 8 h
    expect(squadPlan({ ...base, squads: allSquads(null), scrapersBlocked: true }).next).toEqual([]);
    expect(squadPlan({ ...base, squads: allSquads(null), missionInFlight: true }).notes.join(" ")).toMatch(/misión en curso/);
    expect(squadPlan({ ...base, squads: allSquads(null), otherMissionThisCycle: true }).next).toEqual([]);
    expect(squadPlan({ ...base, themes: [], squads: allSquads(null) }).next).toEqual([]);
  });

  it("the autopilot launches the squad's mission with its markets; the brain never takes it over", () => {
    const f: AutopilotFacts = {
      now: base.now, mode: "SANDBOX", paused: false, themes: base.themes, cycleRunning: false, autopilotMissions: 4,
      lastMissionAt: "2042-05-01T09:00:00.000Z", missionInFlight: false, reviewsLast24h: 0, products: [], lastReportDate: "2042-05-01", squads: allSquads(null),
    };
    const plan = planAutopilotCycle(f);
    const m = plan.actions.find((a) => a.kind === "MISSION");
    expect(m).toMatchObject({ squad: "US", markets: ["US"], query: "mascotas" });
    const brain = commandPlan(plan, { orders: [{ key: "o1", kind: "MISSION", status: "ORDENADA", title: "Buscar productos", why: "reserva", target: { query: "jardín" } }] } as never);
    const missions = brain.plan.actions.filter((a) => a.kind === "MISSION");
    expect(missions).toHaveLength(1);
    expect(missions[0]).toMatchObject({ query: "jardín", brain: "o1" });
    expect(brain.plan.notes.join(" ")).toMatch(/Equipo de US: espera/);
  });
});
