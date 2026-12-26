import { afterAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { createCatalogRuntime, parseKeywords, CatalogScanInputError } from "../src/index.js";

const url = process.env.TEST_DATABASE_URL;
const db = url ? new PrismaClient({ datasources: { db: { url } } }) : undefined;

describe.skipIf(!url)("escáner de catálogo (PostgreSQL integration)", () => {
  const ids: string[] = [];
  afterAll(async () => {
    await db!.catalogScan.deleteMany({ where: { id: { in: ids } } });
    await db?.$disconnect();
  });

  it("sweeps the SANDBOX marketplaces, stores every product with its analysis and filters them", async () => {
    const at = new Date("2026-12-06T10:00:00Z");
    const rt = createCatalogRuntime({ db: db!, env: { EVOLVIX_MODE: "SANDBOX", EVOLVIX_SANDBOX_LATENCY: "off" }, clock: () => at, runner: "cli" });
    const { scanId } = await rt.start({ keywords: parseKeywords("pet accessories"), trigger: "test" });
    ids.push(scanId);
    const scan = (await rt.scan(scanId))!;
    expect(scan.status).toBe("SUCCEEDED");
    expect(scan.done).toBe(12);
    expect(scan.summary!.summary.products).toBeGreaterThan(10);
    const all = await rt.products(scanId);
    expect(all).toHaveLength(scan.summary!.summary.products);
    expect(all.map((p) => p.rank)).toEqual(all.map((_, i) => i + 1));
    const ebay = await rt.products(scanId, { marketplace: "EBAY_US" });
    expect(ebay.length).toBeGreaterThan(0);
    expect(ebay.every((p) => p.product.marketplaces.includes("EBAY_US"))).toBe(true);
    const one = (await rt.product(all[0]!.id))!;
    expect(one.product.components.demand.detail.length).toBeGreaterThan(0);
    expect(one.scan.id).toBe(scanId);
  });

  it("rejects an empty keyword list", () => {
    expect(() => parseKeywords(" , ;")).toThrow(CatalogScanInputError);
    expect(parseKeywords("Pet  Accessories, kitchen gadgets\npet accessories")).toEqual(["pet accessories", "kitchen gadgets"]);
  });
});
