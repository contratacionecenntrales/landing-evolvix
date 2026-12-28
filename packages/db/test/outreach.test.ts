import { afterAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { createOutreachRuntime } from "../src/index.js";

const url = process.env.TEST_DATABASE_URL;
const db = url ? new PrismaClient({ datasources: { db: { url } } }) : undefined;

describe.skipIf(!url)("supplier outreach (PostgreSQL integration)", () => {
  const created: string[] = [];
  afterAll(async () => {
    await db!.supplierThread.deleteMany({ where: { productId: { in: created } } });
    await db!.productDataset.deleteMany({ where: { productId: { in: created } } });
    await db!.product.deleteMany({ where: { id: { in: created } } });
    await db?.$disconnect();
  });

  it("reads a supplier reply into a quote of the product; a reply without figures stays a reply", async () => {
    const p = await db!.product.create({ data: { name: "Outreach test", category: "Home & Kitchen", primaryMarketplace: "AMAZON_US", lengthCm: 20, widthCm: 15, heightCm: 8, weightKg: 0.5, attributes: {} } });
    created.push(p.id);
    const base = { productId: p.id, platform: "ALIBABA", title: "Silicone containers", channel: "ALIBABA", status: "SENT", subject: "RFQ", body: "Hello", unitCostUsd: 2.5, moq: 500, lotUnits: 936, rank: 0.8, policyVersion: "test", lastSentAt: new Date() };
    const a = await db!.supplierThread.create({ data: { ...base, factoryId: "fa", supplier: "Ningbo A" } });
    const b = await db!.supplierThread.create({ data: { ...base, factoryId: "fb", supplier: "Ningbo B" } });
    const rt = createOutreachRuntime({ db: db!, env: { EVOLVIX_MODE: "SANDBOX" }, clock: () => new Date("2026-12-12T10:00:00Z") });

    const r = await rt.recordReply(a.id, "Our FOB price is US$2.35/pc. MOQ: 600 pcs. Production lead time 25 days.", "test");
    expect(r).toMatchObject({ status: "QUOTED", quote: { unitPriceUsd: 2.35, moq: 600, leadDays: 25 } });
    const ds = await db!.productDataset.findFirst({ where: { productId: p.id, kind: "SUPPLIER_QUOTES" }, orderBy: { createdAt: "desc" } });
    expect(ds?.rows).toEqual([expect.objectContaining({ supplier: "Ningbo A", unitCost: 2.35, moq: 600, manufacturingDays: 25, incoterm: "FOB" })]);

    expect((await rt.recordReply(b.id, "Hello, which quantity do you need?", "test")).status).toBe("REPLIED");
    const t = await db!.supplierThread.findUniqueOrThrow({ where: { id: b.id } });
    expect(t.status).toBe("REPLIED");
    expect((t.messages as unknown[]).length).toBe(1);
    // SANDBOX never sends: the delivery channel says so
    expect(rt.delivery()).toMatchObject({ configured: false });
  });
});
