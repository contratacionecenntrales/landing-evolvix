import { describe, expect, it } from "vitest";
import type { SwarmEvent } from "@evolvix/intelligence";
import { applyEvent, elapsed, emptyMission, MAX_LOGS, replay } from "@/lib/swarm-state";

let id = 0;
const ev = (type: SwarmEvent["type"], agentKey: string | null, data: Record<string, unknown> = {}, at = "2026-12-06T09:00:00.000Z"): SwarmEvent =>
  ({ id: ++id, missionId: "m1", taskId: agentKey ? `t-${agentKey}` : null, agentKey, type, at, data });

describe("swarm-state (reductor de la Sala de Juntas)", () => {
  it("reconstruye estados, progreso, registros, debate y propuestas a partir de los eventos", () => {
    id = 0;
    const events = [
      ev("mission.started", null),
      ev("task.queued", "SCOUT_TIKTOK"), ev("task.queued", "SCOUT_META"),
      ev("task.started", "SCOUT_TIKTOK", {}, "2026-12-06T09:00:00.000Z"),
      ev("task.started", "SCOUT_META"),
      ev("task.log", "SCOUT_TIKTOK", { message: "· POST api.apify.com/v2/acts/x 200 · 2600 ms", call: { status: 200 } }),
      ev("task.progress", "SCOUT_TIKTOK", { progress: 0.45, message: "2/4 mercados" }),
      ev("task.failed", "SCOUT_META", { error: "Meta Graph 500" }),
      ev("task.completed", "SCOUT_TIKTOK", { message: "21 items", items: 21 }, "2026-12-06T09:00:04.000Z"),
      ev("report.delivered", "SCOUT_TIKTOK", { to: "HEAD_MARKET_INTEL", findings: [{ severity: "OPPORTUNITY", title: "x" }] }),
      ev("manager.conflict", "HEAD_MARKET_INTEL", { id: "c1", type: "MISSING_SOURCE", title: "Fuente ausente", positions: [], resolution: "r", effect: "NOTED", opportunityKey: null }),
      ev("manager.filtered", "HEAD_MARKET_INTEL", { name: "Bandana", reason: "puntuación 0.1" }),
      ev("brief.ready", "HEAD_MARKET_INTEL", { headline: "1 oportunidad" }),
      ev("jarvis.proposal", "JARVIS", { opportunityKey: "k", name: "Brush", action: "VALIDATE", score: 0.9, reason: "r" }),
      ev("mission.completed", null, { status: "PARTIAL", headline: "Propongo validar 1" }),
    ];
    const s = replay(events);
    expect(s.status).toBe("PARTIAL");
    expect(s.missionId).toBe("m1");
    expect(s.agents.SCOUT_TIKTOK).toMatchObject({ status: "SUCCEEDED", progress: 1, items: 21, message: "21 items" });
    expect(s.agents.SCOUT_TIKTOK!.logs.map((l) => l.kind)).toEqual(["ok", "call", "ok", "ok"]);
    expect(s.agents.SCOUT_META).toMatchObject({ status: "FAILED", message: "Meta Graph 500" });
    expect(s.conflicts.map((c) => c.type)).toEqual(["MISSING_SOURCE"]);
    expect(s.filtered).toEqual([{ name: "Bandana", reason: "puntuación 0.1" }]);
    expect(s.handoffs.map((h) => `${h.from}→${h.to}`)).toEqual(["SCOUT_TIKTOK→HEAD_MARKET_INTEL", "HEAD_MARKET_INTEL→JARVIS"]);
    expect(s.proposals[0]!.action).toBe("VALIDATE");
    expect(s.headline).toBe("Propongo validar 1");
    expect(elapsed(s.agents.SCOUT_TIKTOK!, 0)).toBe(4);
  });

  it("ignora eventos repetidos (reconexión del stream) y de otras misiones", () => {
    id = 0;
    const a = ev("task.started", "HUNTER");
    const s1 = applyEvent(emptyMission("m1"), a);
    expect(applyEvent(s1, a)).toBe(s1);
    expect(applyEvent(s1, { ...ev("task.failed", "HUNTER"), missionId: "otra" })).toBe(s1);
  });

  it("limita el registro de cada terminal", () => {
    id = 0;
    const events = Array.from({ length: MAX_LOGS + 20 }, (_, i) => ev("task.log", "SCOUT_FACTORY", { message: `línea ${i}` }));
    const s = replay(events);
    expect(s.agents.SCOUT_FACTORY!.logs).toHaveLength(MAX_LOGS);
    expect(s.agents.SCOUT_FACTORY!.logs.at(-1)!.text).toBe(`línea ${MAX_LOGS + 19}`);
  });
});
