import { describe, expect, it } from "vitest";
import { missionBoard, type MissionFacts } from "../src/mission.js";

const NOW = "2026-12-21T12:00:00.000Z";
const ago = (min: number) => new Date(new Date(NOW).getTime() - min * 60_000).toISOString();

function facts(over: Partial<MissionFacts> = {}): MissionFacts {
  return {
    now: NOW, mode: "SANDBOX",
    org: [
      { key: "JARVIS", name: "JARVIS", level: 3, department: "EXECUTIVE", title: "CEO" },
      { key: "HUNTER", name: "Agente Hunter", level: 1, department: "MARKET_INTELLIGENCE", title: "Helium 10" },
      { key: "SCOUT_META", name: "Meta Ads Library Spy", level: 1, department: "MARKET_INTELLIGENCE", title: "Meta" },
      { key: "TARIFF_AGENT", name: "Agente de Aranceles", level: 1, department: "IMPORT", title: "Aranceles" },
      { key: "CFO", name: "Agente CFO", level: 1, department: "PRODUCT_SUPPLY", title: "CFO" },
    ],
    activity: [
      { source: "RUN:JARVIS", at: ago(5), ok: true, text: "turno" },
      { source: "RUN:JARVIS", at: ago(200), ok: true, text: "turno antiguo" },
      { source: "TASK:SCOUT_META", at: ago(1), ok: null, running: true, text: "leyendo anuncios" },
      { source: "RUN:HUNTER", at: ago(90), ok: true, text: "informe" },
      { source: "RUN:CFO", at: ago(10), ok: false, text: "falló" },
      { source: "DIRECTOR", at: ago(30), ok: null, text: "Plan GLOBAL: CONDICIONAL" },
      { source: "BRAIN", at: ago(2000), ok: null, text: "fuera de las 24 h" },
    ],
    channels: [
      // last hour: 3 (30 s, 30 s and 59 min ago); previous hour: 1 (90 ago); older than 2 h ignored
      { key: "events", label: "Eventos", unit: "eventos", better: "NONE", times: [ago(0.5), ago(0.5), ago(59), ago(90), ago(500)] },
      { key: "failures", label: "Fallos", unit: "fallos", better: "DOWN", times: [ago(10), ago(70), ago(80)] },
      { key: "tokens", label: "Tokens", unit: "tokens", better: "NONE", times: [ago(3), ago(65)], weights: [1000, 250] },
    ],
    readings: [
      { key: "loss", label: "P(pérdida)", unit: "PCT", value: 0.03, previous: 0.05, at: NOW, better: "DOWN" },
      { key: "profit", label: "Beneficio", unit: "EUR", value: 4000, previous: 4361, at: NOW, better: "UP" },
      { key: "alerts", label: "Críticas", unit: "N", value: 2, previous: null, at: NOW, better: "DOWN" },
    ],
    poll: {
      product: "Contenedores", productId: "p1", at: ago(20), table: "DUDA", tableReason: "falta convencer",
      heads: [
        { key: "HEAD_MARKET_INTEL", area: "Mercado", vote: "SI", reason: "ok" },
        { key: "HEAD_PRODUCT_SUPPLY", area: "Producto", vote: "DUDA", reason: "cotización" },
        { key: "PROJECT_DIRECTOR", area: "Riesgo", vote: "NO", reason: "cola" },
      ],
    },
    clocks: {
      workerStatus: "OK", workerStartedAt: ago(3000), workerBeatAt: ago(0.5),
      lastCycleAt: ago(12), cycleEveryMinutes: 30, autopilotPaused: false,
      lastHeadsAt: ago(20), headsEveryMinutes: 60, lastAuditAt: null, auditEveryMinutes: 15,
    },
    alerts: { open: 9, critical: 0 },
    system: { dbMs: 3.2, heapMb: 120, rssMb: 300, uptimeS: 500, load1: 0.4, cpus: 4 },
    ...over,
  };
}

describe("missionBoard", () => {
  it("bins each channel per minute and compares the last hour with the one before", () => {
    const b = missionBoard(facts());
    const ev = b.channels.find((c) => c.key === "events")!;
    expect(ev.values).toHaveLength(60);
    expect(ev.values[59]).toBe(2); // the two events 30 s ago fall in the last minute
    expect(ev.values[0]).toBe(1); // 59 minutes ago → first bin
    expect([ev.lastHour, ev.prevHour, ev.delta, ev.trend, ev.tone]).toEqual([3, 1, 2, "SUBE", "neutral"]);
    const fail = b.channels.find((c) => c.key === "failures")!;
    expect([fail.lastHour, fail.prevHour, fail.trend, fail.tone]).toEqual([1, 2, "BAJA", "good"]);
    const tok = b.channels.find((c) => c.key === "tokens")!;
    expect([tok.lastHour, tok.prevHour]).toEqual([1000, 250]);
  });

  it("marks readings that go up or down as good or bad news", () => {
    const r = Object.fromEntries(missionBoard(facts()).readings.map((x) => [x.key, x]));
    expect(r.loss!.trend).toBe("BAJA");
    expect(r.loss!.tone).toBe("good");
    expect(r.loss!.delta).toBeCloseTo(-0.02, 10);
    expect([r.profit!.trend, r.profit!.tone, r.profit!.delta]).toEqual(["BAJA", "bad", -361]);
    expect([r.alerts!.trend, r.alerts!.tone, r.alerts!.delta]).toEqual([null, "neutral", null]);
  });

  it("works out each agent's state from what it actually did", () => {
    const b = missionBoard(facts());
    const all = Object.fromEntries(b.departments.flatMap((d) => d.nodes).map((n) => [n.key, n]));
    expect(all.SCOUT_META!.state).toBe("EN_CURSO");
    expect(all.SCOUT_META!.lastText).toBe("leyendo anuncios");
    expect(all.JARVIS!.state).toBe("ACTIVO");
    expect([all.JARVIS!.last1h, all.JARVIS!.last24h, all.JARVIS!.ok24h]).toEqual([1, 2, 2]);
    expect(all.JARVIS!.bins[23]).toBe(1);
    expect(all.HUNTER!.state).toBe("GUARDIA");
    expect(all.CFO!.state).toBe("FALLO");
    expect(all.CFO!.fail24h).toBe(1);
    // the desk of the Director works inside each plan
    expect(all.TARIFF_AGENT!.state).toBe("ACTIVO");
    expect(all.TARIFF_AGENT!.lastText).toBe("Plan GLOBAL: CONDICIONAL");
    // a system with nothing in the last 24 h waits
    expect(all.BRAIN!.state).toBe("ESPERA");
    expect(b.states).toEqual({ EN_CURSO: 1, ACTIVO: 2, GUARDIA: 1, FALLO: 1, ESPERA: 6 });
    // departments in the policy's order, systems last
    expect(b.departments.map((d) => d.key)).toEqual(["EXECUTIVE", "MARKET_INTELLIGENCE", "PRODUCT_SUPPLY", "IMPORT", "SYSTEMS"]);
  });

  it("calls the overall status like a flight director", () => {
    expect(missionBoard(facts()).status).toEqual({ level: "ATENCION", reasons: ["1 fallo(s) en la última hora."] });
    const many = facts({ channels: [{ key: "failures", label: "Fallos", unit: "fallos", better: "DOWN", times: [ago(1), ago(2), ago(3)] }] });
    expect(missionBoard(many).status.level).toBe("ALERTA");
    const calm = facts({ channels: [], clocks: { ...facts().clocks } });
    expect(missionBoard(calm).status).toEqual({ level: "NOMINAL", reasons: [] });
    const down = facts({ channels: [], clocks: { ...facts().clocks, workerStatus: "DOWN" } });
    expect(missionBoard(down).status.level).toBe("ALERTA");
  });

  it("builds the go/no-go poll, countdowns and the log", () => {
    const b = missionBoard(facts());
    expect([b.poll!.go, b.poll!.noGo, b.poll!.hold]).toEqual([1, 1, 1]);
    expect(b.countdowns.find((c) => c.key === "autopilot")!.dueAt).toBe(new Date(new Date(NOW).getTime() + 18 * 60_000).toISOString());
    expect(b.countdowns.find((c) => c.key === "audit")!.dueAt).toBeNull();
    expect(b.log[0]!.who).toBe("Meta Ads Library Spy");
    expect(b.log.find((l) => l.source === "DIRECTOR")!.who).toBe("Director de Proyecto");
    expect(b.met.since).toBe(ago(3000));
  });

  it("is deterministic", () => {
    expect(JSON.stringify(missionBoard(facts()))).toBe(JSON.stringify(missionBoard(facts())));
  });
});
