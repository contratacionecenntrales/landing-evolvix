import { DEFAULT_POLICY, evaluateCandidate, SILICONE_CONTAINERS } from "@evolvix/gatekeeper";
import { describe, expect, it } from "vitest";
import { buildSourcingBoard, evidenceCodes, factoryLeads, type FactoryOffer, type QuoteInput } from "../src/index.js";

const QUOTES: QuoteInput[] = [
  { supplier: "Shenzhen SiliTech", unitCost: 2.85, incoterm: "FOB", moq: 3000, manufacturingDays: 28, notes: "Junta reforzada; FDA 21 CFR 177.2600." },
  { supplier: "Xiamen PackPro (DDP)", unitCost: 4.95, incoterm: "DDP", moq: 1500, manufacturingDays: 18, ddpTransitDays: 32, ddpRegion: "US", notes: "DDP Amazon US." },
  { supplier: "Yiwu Basic", unitCost: 2.6, incoterm: "EXW", moq: 1000, manufacturingDays: 25, notes: "LFGB y EU 10/2011 disponibles." },
];

describe("Sourcing & Factory Intelligence · cotizaciones × marketplaces", () => {
  const board = buildSourcingBoard(SILICONE_CONTAINERS, QUOTES, DEFAULT_POLICY);

  it("la fila del candidato reproduce exactamente la economía del Gatekeeper en cada marketplace", () => {
    const gk = evaluateCandidate(SILICONE_CONTAINERS, { evaluatedAt: new Date("2026-12-07T09:00:00Z") });
    const cand = board.rows[0]!;
    expect(cand.source).toBe("CANDIDATE");
    for (const cell of cand.cells) {
      const ue = gk.unitEconomics[cell.marketplace]!;
      expect(cell.netMargin).toBeCloseTo(ue.netMargin, 4);
      expect(cell.roi).toBeCloseTo(ue.roi, 4);
      expect(cell.landedCost).toBeCloseTo(ue.landed.total, 2);
    }
    expect(board.marketplaces.map((m) => m.marketplace)).toEqual(["AMAZON_US", "TIKTOK_US", "WALMART_US", "AMAZON_DE", "AMAZON_UK"]);
    expect(board.regions).toEqual(["US", "EU", "UK"]);
  });

  it("un DDP con destino US no se aplica a EU/UK y el EXW avisa de los gastos en origen", () => {
    const ddp = board.rows.find((r) => r.supplier.startsWith("Xiamen"))!;
    expect(ddp.cells.filter((c) => c.region === "US").every((c) => c.error === null && c.landedCost !== null)).toBe(true);
    expect(ddp.cells.find((c) => c.marketplace === "AMAZON_DE")!.error).toBe("Precio DDP con destino US: no vale para EU (aranceles distintos).");
    expect(ddp.regions.find((r) => r.region === "EU")).toMatchObject({ landedCostUsd: null, passes: false });
    // DDP landed = unit price + prep (0.12) + inbound: no freight or duty on top
    const us = ddp.cells.find((c) => c.marketplace === "AMAZON_US")!;
    expect(us.landedCost! - 4.95).toBeLessThan(1);
    expect(board.rows.find((r) => r.incoterm === "EXW")!.warnings[0]).toMatch(/^EXW: faltan los gastos en origen/);
  });

  it("una cotización FOB más barata mejora el margen en todos los mercados; el resumen por región es el conservador", () => {
    const cand = board.rows[0]!;
    const cheap = board.rows.find((r) => r.supplier === "Shenzhen SiliTech")!;
    for (const c of cheap.cells) expect(c.netMargin!).toBeGreaterThan(cand.cells.find((x) => x.marketplace === c.marketplace)!.netMargin!);
    const usCells = cheap.cells.filter((c) => c.region === "US");
    expect(cheap.regions.find((r) => r.region === "US")!.netMargin).toBe(Math.min(...usCells.map((c) => c.netMargin!)));
    expect(cheap.warnings).toContain("MOQ 3000 > 2000 unidades por envío: más caja inmovilizada.");
    expect(cheap.moqCashUsd).toBe(8550); // 3000 × 2.85
  });

  it("landed US vs EU en USD por cotización (US paga arancel adicional del 25 %)", () => {
    const cand = board.usVsEu.find((x) => x.supplier === "Cotización del candidato")!;
    expect(cand.us).not.toBeNull();
    expect(cand.eu).not.toBeNull();
    expect(cand.gapPct).toBeCloseTo(cand.eu! / cand.us! - 1, 4);
    expect(board.usVsEu.find((x) => x.supplier.startsWith("Xiamen"))!.gapPct).toBeNull();
    expect(board.bestByRegion.find((b) => b.region === "EU")!.supplier).toBe("Yiwu Basic");
  });

  it("alertas FDA y de contacto alimentario UE con la evidencia de los proveedores", () => {
    const fda = board.requirements.find((r) => r.code === "US_FDA_FOOD_CONTACT")!;
    expect(fda).toMatchObject({ family: "FDA", level: "OK", coveredBy: ["Shenzhen SiliTech"] });
    expect(board.requirements.find((r) => r.code === "EU_FCM")).toMatchObject({ family: "FOOD_EU", level: "OK", coveredBy: ["Yiwu Basic"] });
    expect(board.requirements.find((r) => r.code === "EU_GPSR")).toMatchObject({ level: "WARN", coveredBy: [] });
    expect(board.families.find((f) => f.key === "FDA")).toEqual({ key: "FDA", label: "FDA", critical: 0, warn: 0, ok: 1 });
    expect(evidenceCodes("CE, RoHS y FCC SDoC; sin UN38.3")).toEqual(["EU_CE_LVD_EMC", "EU_ROHS_WEEE", "US_FCC", "US_FCC_SDOC", "US_UN38_3"]);
    expect(evidenceCodes("Reach out for pricing")).toEqual([]);
  });
});

describe("Sourcing & Factory Intelligence · fábricas del radar", () => {
  const offer = (over: Partial<FactoryOffer>): FactoryOffer => ({
    id: "f1", platform: "ALIBABA", title: "Silicone lick mat", supplierName: "A", supplierYears: 6, verified: true, tradeAssurance: true, rating: 4.8,
    currency: "USD", incoterm: "FOB", priceTiers: [{ minQty: 500, price: 1.2 }, { minQty: 2000, price: 0.95 }], moq: 500, productionDays: 15,
    oem: true, odm: false, privateLabel: true, newArrival: true, orders30d: 120, originCountry: "CN", source: "APIFY", ...over,
  });
  it("convierte 1688 (CNY, EXW) a USD y estima el landed por región con el factor de la política", () => {
    const leads = factoryLeads([offer({}), offer({ id: "f2", platform: "1688", currency: "CNY", incoterm: "EXW", priceTiers: [{ minQty: 300, price: 7.2 }], moq: 300, verified: false, tradeAssurance: false, supplierYears: 2 })]);
    const a = leads.find((l) => l.id === "f1")!;
    expect(a.unitCostUsd).toBe(1.2);
    expect(a.estimatedLandedUsd).toEqual({ US: 1.86, EU: 1.62, UK: 1.62 }); // 1.2 × 1.55 / 1.35
    expect(a.customisation).toEqual(["OEM", "Private label"]);
    const b = leads.find((l) => l.id === "f2")!;
    expect(b.unitCostUsd).toBeCloseTo(7.2 / 7.2, 2); // policy cnyPerUsd
    expect(b.notes.some((n) => n.includes("EXW"))).toBe(true); // the factory score already flags missing origin costs
    expect(leads[0]!.id).toBe("f1"); // verified + Trade Assurance + track record rank first
  });
});
