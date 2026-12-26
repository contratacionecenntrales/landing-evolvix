import { afterAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { evaluateCandidate, SANDBOX_CANDIDATES } from "@evolvix/gatekeeper";
import { createAdBrainRuntime, createRepos } from "../src/index.js";

const url = process.env.TEST_DATABASE_URL;
const db = url ? new PrismaClient({ datasources: { db: { url } } }) : undefined;
const containers = SANDBOX_CANDIDATES.find((c) => /Container/i.test(c.product.name))!;

describe.skipIf(!url)("Cerebro de anuncios (PostgreSQL integration)", () => {
  let productId = "";
  let planId = "";
  afterAll(async () => {
    if (productId) await db!.adBrainRound.deleteMany({ where: { productId } });
    if (planId) await db!.directorPlan.delete({ where: { id: planId } });
    await db?.$disconnect();
  });

  it("round 1 of 450 ads for the Director's product, demo results, analysis and the next round", async () => {
    const repos = createRepos(db!);
    const input = { ...containers, id: "ad-brain-test" };
    productId = (await repos.evaluations.save({ input, result: evaluateCandidate(input, { evaluatedAt: new Date("2026-12-04T08:00:00Z") }), triggeredBy: "test" })).productId;
    const plan = await db!.directorPlan.create({ data: {
      planDate: "2031-02-01", trigger: "test", mode: "SANDBOX", policyVersion: "test", gatekeeperPolicyVersion: "test", status: "LISTO", productEur: 6000, productId,
      plan: { chosen: { productId, name: input.product.name, currency: "USD", unit: { price: 24.99, netProfit: 9.5 } } }, createdAt: new Date("2031-02-01T08:00:00Z"),
    } });
    planId = plan.id;
    const rt = createAdBrainRuntime({ db: db!, env: { EVOLVIX_MODE: "SANDBOX" } });
    const r1 = await rt.start("test");
    expect(r1.round).toBe(1);
    expect(r1.plan.ads).toHaveLength(450);
    expect(r1.plan.maxCpa).toBe(9.5);
    expect((await rt.start("test")).id).toBe(r1.id);
    await expect(rt.next(r1.id, "test")).rejects.toThrow(/resultados/);

    const csv = ["Ad name,Impressions,3-second video plays,ThruPlays,Link clicks,Purchases,Amount spent (USD)", "Contenedores H01-M1-C1,1200,300,90,12,2,12.40", "sin codigo,10,1,0,0,0,0"].join("\n");
    const up = await rt.upload(r1.id, csv, "meta.csv");
    expect(up.status).toBe("ANALYZED");
    expect(up.results!.errors).toHaveLength(1);

    const demo = await rt.loadDemo(r1.id);
    expect(demo.resultsSource).toBe("DEMO");
    expect(demo.analysis!.topHooks).toHaveLength(5);
    expect(demo.controlAdId).toBeTruthy();
    const r2 = await rt.next(r1.id, "test");
    expect(r2.round).toBe(2);
    expect(r2.plan.control?.adId).toBe(demo.controlAdId);
    expect((await rt.next(r1.id, "test")).id).toBe(r2.id);
    const o = await rt.overview();
    expect(o.rounds.map((r) => r.round)).toEqual([2, 1]);

    await expect(createAdBrainRuntime({ db: db!, env: { EVOLVIX_MODE: "LIVE" } }).loadDemo(r2.id)).rejects.toThrow(/LIVE/);
  });
});
