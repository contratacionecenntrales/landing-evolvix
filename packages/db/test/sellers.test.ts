import { afterAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { createSellerIntelRuntime, toSellerRow } from "../src/index.js";

const url = process.env.TEST_DATABASE_URL;
const db = url ? new PrismaClient({ datasources: { db: { url } } }) : undefined;

describe("Analista de vendedores · lectura de filas", () => {
  it("reads the seller fields and falls back to the original cells of older uploads", () => {
    const r = toSellerRow({ asin: "B1", brand: "Nuevaco", monthlyRevenue: 9000, price: 20 }, { "Creation Date": "2030-11-01", "Seller Age (mo)": "3", "Review velocity": "1,200" });
    expect(r).toMatchObject({ asin: "B1", brand: "Nuevaco", createdAt: "2030-11-01", sellerAgeMonths: 3, reviewVelocity: 1200, sponsored: false });
    expect(toSellerRow({ brand: "x" }, {})).toBeNull();
  });
});

describe.skipIf(!url)("Analista de vendedores (PostgreSQL integration)", () => {
  const at = new Date("2031-01-15T10:00:00Z");
  let projectId = "";
  afterAll(async () => {
    if (projectId) await db!.researchProject.delete({ where: { id: projectId } });
    await db!.sellerIntelReport.deleteMany({ where: { reportDate: "2031-01-15" } });
    await db?.$disconnect();
  });

  it("reads every Xray upload of a niche, profiles its sellers and stores one report per day", async () => {
    const p = await db!.researchProject.create({ data: { name: "Vendedores · test de integración", marketplace: "AMAZON_US" } });
    projectId = p.id;
    const rows = (week: number) => [
      { asin: "ZQTEST0001", brand: "Veteranox", price: 30, monthlyRevenue: week === 1 ? 50000 : 40000, reviews: 3000, rating: 4.5, salesTrend90d: -0.1, sellerAgeMonths: 60 },
      { asin: "ZQTEST0002", brand: "Nuevaco", price: 22, monthlyRevenue: week === 1 ? 5000 : 15000, reviews: 80, rating: 4.3 },
      { asin: "ZQTEST0003", brand: "Medianix", price: 25, monthlyRevenue: 20000, reviews: 900, rating: 4.4, salesTrend90d: 0.02, sellerAgeMonths: 30 },
    ];
    for (const week of [1, 2]) {
      await db!.dataImport.create({ data: {
        projectId, source: "HELIUM10_XRAY", status: "SUCCEEDED", startedAt: new Date(`2031-01-0${week * 4}T10:00:00Z`), finishedAt: new Date(`2031-01-0${week * 4}T10:00:01Z`),
        rows: { create: rows(week).map((d, i) => ({ line: i + 2, valid: true, data: d, raw: d.brand === "Nuevaco" ? { "Seller Age (mo)": "4" } : {} })) },
      } });
    }
    const rt = createSellerIntelRuntime({ db: db!, env: { EVOLVIX_MODE: "SANDBOX" }, clock: () => at });
    const run = await rt.run("test");
    expect(run.reportDate).toBe("2031-01-15");
    const niche = run.report.niches.find((n) => n.projectId === projectId)!;
    expect(niche.snapshots).toBe(2);
    const by = (n: string) => run.report.sellers.find((s) => s.name === n)!;
    // Nuevaco: 4 months (from the original cell), 15 000 / 5 000 − 1 = +200 % between uploads
    expect(by("Nuevaco")).toMatchObject({ stage: "NUEVO", outcome: "FUNCIONA", sellerAgeMonths: 4, totals: { revenueDelta: 2 } });
    // Veteranox: 40 000 / 50 000 − 1 = −20 % and −10 % in 90 days
    expect(by("Veteranox").outcome).toBe("NO_FUNCIONA");
    const latest = (await rt.latest())!;
    expect(latest.reportDate).toBe("2031-01-15");
    expect(latest.report.inputHash).toBe(run.report.inputHash);
    await rt.run("test-2");
    expect(await db!.sellerIntelReport.count({ where: { reportDate: "2031-01-15" } })).toBe(1);
  }, 30_000);
});
