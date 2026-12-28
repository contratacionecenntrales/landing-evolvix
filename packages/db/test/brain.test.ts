import { afterAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { createBrainRuntime } from "../src/index.js";

const url = process.env.TEST_DATABASE_URL;
const db = url ? new PrismaClient({ datasources: { db: { url } } }) : undefined;

describe.skipIf(!url)("el Cerebro (PostgreSQL integration)", () => {
  const ids: string[] = [];
  afterAll(async () => {
    await db!.brainCycle.deleteMany({ where: { id: { in: ids } } });
    await db?.$disconnect();
  });

  it("thinks from the tables, records what ran and remembers it in the next thought", async () => {
    const at = new Date("2031-01-01T10:00:00Z");
    const rt = createBrainRuntime({ db: db!, env: { EVOLVIX_MODE: "SANDBOX" }, clock: () => at });
    const t = await rt.think(at);
    expect(t.krs).toHaveLength(8);
    expect(t.progress).toBeGreaterThanOrEqual(0);
    expect(t.progress).toBeLessThanOrEqual(100);
    const ordered = t.orders.find((o) => o.status === "ORDENADA" && o.kind !== "OUTREACH");
    const outcomes = [{ kind: "OUTREACH", status: "SUCCEEDED" as const }, ...(ordered ? [{ kind: ordered.kind, brain: ordered.key, status: "SUCCEEDED" as const }] : [])];
    const row = await rt.record(t, outcomes, null);
    ids.push(row.id);
    const executed = row.executed as Array<{ key: string }>;
    if (ordered) expect(executed.map((e) => e.key)).toContain(ordered.key);
    const mem = await rt.memory();
    expect(mem[0]!.at).toBe(at.toISOString());
    expect(Object.keys(mem[0]!.progress)).toHaveLength(8);
    const next = await rt.think(at);
    expect(next.delta).not.toBeNull();
  }, 30_000);
});
