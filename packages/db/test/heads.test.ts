import { afterAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { HEADS_POLICY } from "@evolvix/ops";
import { createHeadsRuntime } from "../src/index.js";

const url = process.env.TEST_DATABASE_URL;
const db = url ? new PrismaClient({ datasources: { db: { url } } }) : undefined;

describe.skipIf(!url)("Mesa de responsables (PostgreSQL integration)", () => {
  const created: string[] = [];
  afterAll(async () => {
    await db!.headsRound.deleteMany({ where: { id: { in: created } } });
    await db?.$disconnect();
  });

  it("votes every hour on the pipeline, stores each round and compares it with the previous one", { timeout: 120_000 }, async () => {
    // a clock after every other test's rounds: this test's rounds are the latest
    let now = new Date("2041-03-01T10:00:00Z");
    const heads = createHeadsRuntime({ db: db!, clock: () => now });
    const first = await heads.tick("test");
    expect(first).not.toBeNull();
    created.push(first!.id);
    const row = await db!.headsRound.findUniqueOrThrow({ where: { id: first!.id } });
    expect(row.products).toBe(first!.round.summary.products);
    expect(row.yes + row.no + row.doubt).toBe(row.products);
    for (const p of first!.round.products) expect(p.heads).toHaveLength(HEADS_POLICY.heads.length);
    // not due again within the hour
    now = new Date(now.getTime() + 30 * 60_000);
    expect(await heads.due()).toBe(false);
    expect(await heads.tick("test")).toBeNull();
    // after an hour: a new round, compared with the previous one (same pipeline → no product changed its vote)
    now = new Date(now.getTime() + 31 * 60_000);
    const second = await heads.tick("test");
    expect(second).not.toBeNull();
    created.push(second!.id);
    expect(second!.round.headline).not.toContain("primera ronda");
    expect((await heads.latest())!.id).toBe(second!.id);
    expect((await heads.history(2)).map((h) => h.id)).toEqual([second!.id, first!.id]);
    const p = first!.round.products[0];
    if (p) expect((await heads.productHistory(p.productId, 2)).length).toBe(2);
  });
});
