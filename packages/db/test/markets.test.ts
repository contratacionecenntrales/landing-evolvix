import { afterAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { allowedMarkets, marketSpace, resolveMarket } from "@evolvix/ops";
import { createAccessRuntime, createBrainRuntime, createDirectorRuntime, createMarketsRuntime, EvaluationsRepo, OpsRepo } from "../src/index.js";

const url = process.env.TEST_DATABASE_URL;
const db = url ? new PrismaClient({ datasources: { db: { url } } }) : undefined;

describe.skipIf(!url)("Mercados (PostgreSQL integration)", () => {
  const tag = `${process.pid}.${Date.now().toString(36)}`;
  const ids: { users: string[]; projects: string[] } = { users: [], projects: [] };
  afterAll(async () => {
    await db!.alert.deleteMany({ where: { product: { projectId: { in: ids.projects } } } });
    await db!.product.deleteMany({ where: { projectId: { in: ids.projects } } });
    await db!.researchProject.deleteMany({ where: { id: { in: ids.projects } } });
    await db!.user.deleteMany({ where: { id: { in: ids.users } } });
    await db?.$disconnect();
  });

  it("stores the countries of a user, ignores unknown keys and resolves the market they may open", { timeout: 30_000 }, async () => {
    const access = createAccessRuntime({ db: db! });
    const u = await access.createUser({ email: `lucia.${tag}@example.com`, name: "Lucía", role: "OPERATOR", password: "una-clave-larga-1", markets: ["es", "DE", "MARTE", "ES"] }, "test");
    ids.users.push(u.id);
    expect((await access.current(u.id))?.markets).toEqual(["ES", "DE"]);
    const allowed = allowedMarkets({ role: "OPERATOR", markets: ["ES", "DE"] });
    expect(allowed.map((m) => m.key)).toEqual(["ES", "DE"]);
    // A cookie pointing at a country they may not open falls back to their first market.
    expect(resolveMarket("US", allowed).key).toBe("ES");
    await access.update(u.id, { markets: [] });
    expect((await access.current(u.id))?.markets).toEqual([]);
    expect(allowedMarkets({ role: "OPERATOR", markets: [] })[0]!.key).toBe("GLOBAL");
  });

  it("counts niches and products per market from the tables", { timeout: 30_000 }, async () => {
    const es = await db!.researchProject.create({ data: { name: `Mercados ES ${tag}`, marketplace: "AMAZON_ES" } });
    ids.projects.push(es.id);
    const product = await db!.product.create({ data: { name: `Producto ES ${tag}`, category: "Hogar", primaryMarketplace: "AMAZON_ES", projectId: es.id, lengthCm: 10, widthCm: 10, heightCm: 5, weightKg: 0.2, attributes: {} } });
    const rt = createMarketsRuntime({ db: db! });
    const before = await rt.facts();
    const [spain, uk] = await rt.cards([marketSpace("ES")!, marketSpace("UK")!]);
    expect(spain!.niches).toBe(before.niches.filter((n) => n.marketplace.endsWith("_ES")).length);
    expect(spain!.niches).toBeGreaterThanOrEqual(1);
    expect(spain!.products).toBeGreaterThanOrEqual(1);
    expect(before.niches.some((n) => n.marketplace === "AMAZON_ES")).toBe(true);
    expect(uk!.key).toBe("UK");
  });

  it("counts the sidebar alerts of the chosen market only", { timeout: 30_000 }, async () => {
    const ops = new OpsRepo(db!, new EvaluationsRepo(db!));
    const product = await db!.product.findFirstOrThrow({ where: { projectId: { in: ids.projects } } });
    const at = new Date("2031-02-01T10:00:00Z");
    const mk = (key: string, marketplace: "AMAZON_ES" | null, severity: "CRITICAL" | "WARNING") => db!.alert.create({ data: {
      key: `${key}-${tag}`, kind: "TEST", severity, stateful: false, productId: product.id, marketplace, title: "t", body: "b", data: {}, firstSeenAt: at, lastSeenAt: at,
    } });
    const before = { es: await ops.alertCounts(["AMAZON_ES", "TIKTOK_ES"]), uk: await ops.alertCounts(["AMAZON_UK", "TIKTOK_UK"]), all: await ops.alertCounts() };
    await mk("es-own", "AMAZON_ES", "CRITICAL");
    await mk("es-product", null, "WARNING");
    const es = await ops.alertCounts(["AMAZON_ES", "TIKTOK_ES"]);
    expect(es.open - before.es.open).toBe(2);
    expect(es.critical - before.es.critical).toBe(1);
    expect(await ops.alertCounts(["AMAZON_UK", "TIKTOK_UK"])).toEqual(before.uk);
    expect((await ops.alertCounts()).open - before.all.open).toBe(2);
  });

  it("the Director and the Brain work per country: own plan, own budget, own Amazon", { timeout: 180_000 }, async () => {
    // a clock after every other test's plans: this test's plans are the latest of their market
    const clock = () => new Date("2040-01-15T10:00:00Z");
    const director = createDirectorRuntime({ db: db!, clock });
    const brain = createBrainRuntime({ db: db!, clock });
    const globalBefore = await director.currentBudget("GLOBAL");
    const es = await director.run("test:mercados", { productEur: 4321 }, "test", "ES");
    const de = await director.run("test:mercados", undefined, "test", "DE");
    try {
      expect(es.market).toBe("ES");
      expect(es.target).toBe("AMAZON_ES");
      expect(de.target).toBe("AMAZON_DE");
      // each country keeps its own latest plan and budget; the global plan and budget do not move
      expect((await director.latest("ES"))?.id).toBe(es.id);
      expect((await director.latest("DE"))?.id).toBe(de.id);
      expect((await director.latest("GLOBAL"))?.market ?? "GLOBAL").toBe("GLOBAL");
      expect((await director.currentBudget("ES")).productEur).toBe(4321);
      expect((await director.currentBudget("GLOBAL")).productEur).toBe(globalBefore.productEur);
      // a country store sells only on that country's marketplaces
      for (const mp of es.plan.store?.settings.marketplaces ?? []) expect(marketSpace("ES")!.marketplaces).toContain(mp);
      // a chosen product was evaluated on the country's Amazon; with none, the headline says so
      if (es.plan.chosen) expect(es.plan.chosen.marketplace).toBe("AMAZON_ES");
      else expect(es.plan.headline).toMatch(/Amazon España/);
      // the brain thinks with the country's plan (and shows no change against the global memory)
      const t = await brain.think(clock(), "DE");
      const product = t.krs.find((k) => k.key === "CANDIDATE");
      if (de.plan.chosen && product) expect(product.value).toContain(de.plan.chosen.name);
      expect(t.delta).toBeNull();
    } finally {
      await db!.directorPlan.deleteMany({ where: { id: { in: [es.id, de.id] } } });
    }
  });
});
