import { afterAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { createLiveRuntime } from "../src/index.js";

const url = process.env.TEST_DATABASE_URL;
const db = url ? new PrismaClient({ datasources: { db: { url } } }) : undefined;

describe.skipIf(!url)("live command board (PostgreSQL integration)", () => {
  afterAll(async () => { await db?.$disconnect(); });

  it("reads the company's own tables into exact counts and a feed, the same at the same instant", async () => {
    const now = new Date();
    const rt = createLiveRuntime({ db: db!, env: { EVOLVIX_MODE: "SANDBOX" }, clock: () => now });
    const [a, b] = [await rt.snapshot(), await rt.snapshot()];
    expect(a.kpis.products).toBe(await db!.product.count());
    expect(a.kpis.alertsOpen).toBe(await db!.alert.count({ where: { status: { in: ["OPEN", "ACKNOWLEDGED"] } } }));
    expect(a.kpis.runs24h).toBe(await db!.agentRun.count({ where: { startedAt: { gt: new Date(now.getTime() - 86_400_000), lte: now } } }));
    expect(a.series.activity.values).toHaveLength(24);
    expect(a.feed.length).toBeLessThanOrEqual(14);
    expect(a.feed.map((x) => x.at)).toEqual([...a.feed.map((x) => x.at)].sort().reverse());
    expect(b).toEqual(a);
  }, 30_000);
});
