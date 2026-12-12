import { describe, expect, it } from "vitest";
import { ReplayTransport } from "@evolvix/marketplaces";
import {
  classifyAngles, classifyFunnel, classifyHook, detectOffers, idf, INTEL_POLICY, MissionPlanError, ORG, planMission, scoreAd, scoreFactory, scoreTikTok,
  screeningMargin, similarity, tokens, unitCostUsd, type FactoryOffer, type MetaAd, type TikTokProduct,
} from "../src/index.js";
import { num, rate } from "../src/connectors/trace.js";
import { tiktokProduct } from "../src/connectors/normalize.js";

const NOW = new Date("2026-12-06T09:00:00Z");

describe("planMission", () => {
  it("orden del CEO → nicho, palabra clave en inglés y mercados", () => {
    const p = planMission("Investiga el nicho de accesorios para mascotas en USA y Europa");
    expect(p.niche).toBe("accesorios para mascotas");
    expect(p.keywords).toEqual(["pet accessories"]);
    expect(p.markets).toEqual(["US", "UK", "DE", "FR", "IT", "ES"]);
  });
  it("comas, mercados sueltos y correcciones del formulario", () => {
    const p = planMission("Analiza utensilios de cocina en Estados Unidos, Reino Unido y Alemania");
    expect(p.keywords).toEqual(["kitchen gadgets"]);
    expect(p.markets).toEqual(["US", "UK", "DE"]);
    const o = planMission("Investiga gadgets raros", { keywords: ["desk gadgets"], markets: ["ES"] });
    expect(o.keywords).toEqual(["desk gadgets"]);
    expect(o.markets).toEqual(["ES"]);
  });
  it("una orden sin nicho no lanza una búsqueda vacía; las palabras de enlace sobrantes se quitan", () => {
    expect(() => planMission("")).toThrow(MissionPlanError);
    expect(() => planMission("en USA y Europa")).toThrow(/no dice qué investigar/);
    expect(planMission("en USA y Europa", { keywords: ["dog bowl"] }).keywords).toEqual(["dog bowl"]);
    const p = planMission("Investiga accesorios para mascotas solo en UK");
    expect(p.niche).toBe("accesorios para mascotas");
    expect(p.markets).toEqual(["UK"]);
  });
  it("sin mercados → US y los 5 de Europa, con nota", () => {
    const p = planMission("Investiga fitness en casa");
    expect(p.keywords).toEqual(["home fitness"]);
    expect(p.markets).toHaveLength(6);
    expect(p.notes.join(" ")).toContain("Sin mercados");
  });
});

describe("texto", () => {
  it("canonicaliza entre idiomas: el mismo producto en alemán, español e inglés comparte tokens", () => {
    const en = tokens("Self-Cleaning Slicker Brush for Dogs and Cats");
    const de = tokens("Selbstreinigende Zupfbürste für Hunde und Katzen");
    const es = tokens("Cepillo autolimpiable para perros y gatos");
    for (const t of ["selfcleaning", "brush", "dog", "cat"]) {
      expect(en).toContain(t);
      expect(de).toContain(t);
      expect(es).toContain(t);
    }
  });
  it("similitud coseno IDF: idénticos = 1, sin palabras en común = 0", () => {
    const a = tokens("silicone lick mat dog");
    const b = tokens("gps tracker collar");
    const w = idf([a, b]);
    expect(similarity(a, a, w)).toBeCloseTo(1, 10);
    expect(similarity(a, b, w)).toBe(0);
  });
  it("hooks, ángulos, ofertas y embudo por léxico versionado", () => {
    expect(classifyHook("POV: watch how the fur slides off")).toEqual(expect.arrayContaining(["POV", "DEMO"]));
    expect(classifyAngles("Tired of fur? 30-day money back guarantee")).toEqual(expect.arrayContaining(["PROBLEM_SOLUTION", "GUARANTEE"]));
    expect(detectOffers("Buy 2, save 15% today only")).toContain("2x1 / bundle");
    expect(detectOffers("jetzt 20% Rabatt")).toContain("Descuento %");
    expect(classifyFunnel("AMAZON.COM")).toBe("AMAZON");
    expect(classifyFunnel("PAWFECTGROOM.SHOP")).toBe("SHOPIFY_STORE");
  });
  it("números de scrapers: $, K, %, coma decimal europea", () => {
    expect(num("$1,234.56")).toBe(1234.56);
    expect(num("1.234,5")).toBe(1234.5);
    expect(num("1.2K")).toBe(1200);
    expect(num("20%")).toBe(0.2);
    expect(rate(20)).toBe(0.2);
    expect(rate("18%")).toBeCloseTo(0.18, 10);
    expect(rate(0.15)).toBe(0.15);
  });
  it("normalizador TikTok acepta alias de campos", () => {
    const p = tiktokProduct({ productId: "9", product_title: "Lick Mat", sales_7d: "1.4K", sales_prev_7d: 700, commissionRate: "20%", creators: 12 }, "US", "APIFY")!;
    expect(p.id).toBe("tt-US-9");
    expect(p.sales7d).toBe(1400);
    expect(p.commissionRate).toBe(0.2);
    expect(p.currency).toBe("USD");
  });
});

describe("puntuaciones (cálculo a mano)", () => {
  it("TikTok: 100 ventas/día, +40 % semanal, 30 creadores, 20 % comisión, 6 % engagement", () => {
    const p = { sales7d: 700, salesPrev7d: 500, creators: 30, commissionRate: 0.2, engagementRate: 0.06 } as TikTokProduct;
    // dailySales 100 → 0.6·(100−30)/120 = 0.35 · growth 0.4 → 0.5 + 0.35·(0.2/0.4) = 0.675 · creators 30 → 0.5
    // commission 0.20 → 1 · engagement 0.06 → 0.6
    // 0.3·0.35 + 0.3·0.675 + 0.15·0.5 + 0.1·1 + 0.15·0.6 = 0.105 + 0.2025 + 0.075 + 0.1 + 0.09 = 0.5725
    const s = scoreTikTok(p);
    expect(s.components.dailySales).toBeCloseTo(0.35, 10);
    expect(s.components.growth).toBeCloseTo(0.675, 10);
    expect(s.score).toBe(0.5725);
  });
  it("Anuncio: 45 días activo, 3 variantes, 1 país", () => {
    const ad = { startDate: "2026-10-22T09:00:00.000Z", stopDate: null } as MetaAd;
    // days 45 → 0.8 + 0.2·15/30 = 0.9 · variants 3 → 0.7 · countries 1 → 0.3
    // 0.6·0.9 + 0.25·0.7 + 0.15·0.3 = 0.54 + 0.175 + 0.045 = 0.76
    expect(scoreAd(ad, { variants: 3, countries: 1 }, NOW).score).toBe(0.76);
  });
  it("Fábrica: precio por tramo y CNY → USD", () => {
    const o = { currency: "CNY", priceTiers: [{ minQty: 50, price: 11.2 }, { minQty: 500, price: 9.8 }], moq: 50 } as FactoryOffer;
    expect(unitCostUsd(o, 50)).toBeCloseTo(11.2 / 7.2, 10); // 1.5556
    expect(unitCostUsd(o, 500)).toBeCloseTo(9.8 / 7.2, 10); // 1.3611
    expect(unitCostUsd(o, 499)).toBeCloseTo(11.2 / 7.2, 10);
  });
  it("Fábrica: MOQ 100, 12 días, 9 años, 4.8★, OEM+ODM, verificado + Trade Assurance", () => {
    const o = { moq: 100, productionDays: 12, supplierYears: 9, rating: 4.8, oem: true, odm: true, privateLabel: true, verified: true, tradeAssurance: true, incoterm: "FOB" } as FactoryOffer;
    // moq 100 → 1 − 0.2·50/250 = 0.96 · production 12 → 1 − 0.3·5/13 = 0.884615 · years 9 → 1 · rating 4.8 → 0.7 + 0.3·0.2/0.3 = 0.9
    // 0.25·0.96 + 0.2·0.884615 + 0.15·1 + 0.15·0.9 + 0.15·1 + 0.1·1 = 0.24 + 0.176923 + 0.15 + 0.135 + 0.15 + 0.1 = 0.951923
    expect(scoreFactory(o).score).toBe(0.9519);
  });
  it("Margen de cribado Amazon DE: IVA fuera, tarifas SP-API, FOB × FX × factor", () => {
    const m = screeningMargin({ id: "AMAZON_DE-X", marketplace: "AMAZON_DE", title: "x", currency: "EUR", price: 16.99, source: "SP_API",
      fees: { referralFee: 2.55, fulfillmentFee: 3.42, source: "SP-API getMyFeesEstimate X" } }, 1.85);
    // neto = 16.99 / 1.19 = 14.277311 · aterrizado = 1.85 × 0.92 × 1.35 = 2.29770
    // margen = (14.277311 − 2.55 − 3.42 − 2.2977) / 14.277311 = 6.009611 / 14.277311 = 0.420919
    expect(m.netRevenue).toBe(14.28);
    expect(m.landedCost).toBe(2.3);
    expect(m.margin).toBe(0.4209);
    expect(m.estimated).toBe(true);
  });
});

describe("organigrama", () => {
  it("3 niveles coherentes: cada nodo reporta a uno del nivel superior; Jarvis no reporta a nadie", () => {
    for (const n of ORG) {
      if (n.level === 3) { expect(n.reportsTo).toBeNull(); continue; }
      const boss = ORG.find((b) => b.key === n.reportsTo)!;
      // the only exception: the Heads of the launch desk (level 2) work for the Project Director (level 2), who reports to Jarvis
      if (boss.key === "PROJECT_DIRECTOR") expect(["IMPORT", "LEGAL", "TAX", "SECTORS", "LOGISTICS", "QUALITY", "MARKETING", "DESIGN"]).toContain(n.department);
      else expect(boss.level).toBe(n.level + 1);
    }
    expect(ORG.filter((n) => n.reportsTo === "PROJECT_DIRECTOR").map((n) => n.key)).toEqual(["HEAD_IMPORT", "HEAD_LEGAL", "HEAD_TAX", "HEAD_SECTORS", "HEAD_LOGISTICS", "HEAD_QUALITY", "HEAD_MARKETING", "HEAD_DESIGN"]);
    expect(ORG.filter((n) => n.reportsTo === "HEAD_MARKET_INTEL").map((n) => n.key)).toEqual(["SCOUT_TIKTOK", "SCOUT_META", "SCOUT_FACTORY", "SCOUT_ARBITRAGE", "HUNTER", "SELLER_ANALYST"]);
  });
});

describe("ReplayTransport", () => {
  it("query null = el parámetro debe faltar (primera página frente a la de cursor)", async () => {
    const r = new ReplayTransport([
      { recordedAt: "2026-12-01T00:00:00Z", method: "GET", host: "h", path: "/p", query: { after: null }, status: 200, body: { page: 1 } },
      { recordedAt: "2026-12-01T00:00:01Z", method: "GET", host: "h", path: "/p", query: { after: "c1" }, status: 200, body: { page: 2 } },
    ], () => NOW);
    expect(JSON.parse((await r.transport({ method: "GET", url: "https://h/p?q=1", headers: {} })).body).page).toBe(1);
    expect(JSON.parse((await r.transport({ method: "GET", url: "https://h/p?q=1&after=c1", headers: {} })).body).page).toBe(2);
  });
});

void INTEL_POLICY;
