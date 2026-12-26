import { afterAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { ORG } from "@evolvix/intelligence";
import { MISSION_POLICY } from "@evolvix/ops";
import { createMissionRuntime } from "../src/index.js";

const url = process.env.TEST_DATABASE_URL;
const db = url ? new PrismaClient({ datasources: { db: { url } } }) : undefined;

describe.skipIf(!url)("Control de misión (PostgreSQL integration)", () => {
  const created: string[] = [];
  afterAll(async () => {
    await db!.agentRun.deleteMany({ where: { id: { in: created } } });
    await db?.$disconnect();
  });

  it("shows every agent, the telemetry of the last hour and what each one is doing", { timeout: 60_000 }, async () => {
    // a clock far after every other test's rows: only this test's runs fall inside the windows
    const now = new Date("2042-05-01T10:00:00Z");
    const at = (min: number) => new Date(now.getTime() - min * 60_000);
    const ok = await db!.agentRun.create({ data: { agent: "CFO", status: "SUCCEEDED", task: "Caja del lote", input: {}, startedAt: at(20), finishedAt: at(18), tokensIn: 1200, tokensOut: 300 } });
    const bad = await db!.agentRun.create({ data: { agent: "LISTING", status: "FAILED", task: "Listing en inglés", input: {}, startedAt: at(95), finishedAt: at(90) } });
    created.push(ok.id, bad.id);

    const mission = createMissionRuntime({ db: db!, clock: () => now, shareMs: 0 });
    const board = await mission.snapshot();
    const nodes = board.departments.flatMap((d) => d.nodes);
    expect(nodes).toHaveLength(ORG.length + MISSION_POLICY.systems.length);
    const byKey = Object.fromEntries(nodes.map((n) => [n.key, n]));
    expect(byKey.CFO!.state).toBe("ACTIVO");
    expect(byKey.CFO!.lastText).toBe("Entregó · Caja del lote");
    expect(byKey.LISTING!.state).toBe("FALLO");
    const ch = Object.fromEntries(board.channels.map((c) => [c.key, c]));
    expect(ch.runs!.lastHour).toBe(1);
    expect(ch.runs!.prevHour).toBe(1);
    expect(ch.tokens!.lastHour).toBe(1500);
    expect(ch.failures!.lastHour).toBe(0);
    expect(ch.failures!.prevHour).toBe(1);
    expect(board.system!.dbMs).toBeGreaterThanOrEqual(0);
    expect(board.log[0]!.who).toBe("Agente CFO");

    // sales and money: every followed launch, totals never mixing currencies
    const money = board.money!;
    expect(money.everyMinutes).toBe(120);
    expect(money.launches).toHaveLength(await db!.launchTracking.count());
    for (const t of money.totals) {
      const mine = money.launches.filter((l) => l.currency === t.currency);
      expect(t.revenue).toBeCloseTo(mine.reduce((a, l) => a + (l.revenue ?? 0), 0), 6);
    }
    expect(board.countdowns.some((c) => c.key === "sales")).toBe(true);

    // screens opened at once share one snapshot
    const shared = createMissionRuntime({ db: db!, clock: () => now, shareMs: 60_000 });
    expect(shared.snapshot()).toBe(shared.snapshot());
  });
});
