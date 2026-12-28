import { describe, expect, it } from "vitest";
import { sameBrand, sellerIntel, sellerKey, type SellerIntelInput, type SellerListingRow } from "../src/sellers.js";

const row = (o: Partial<SellerListingRow> & { asin: string; brand: string }): SellerListingRow => ({
  title: `${o.brand} silicone containers`, seller: `${o.brand} Store`, sellerCountry: "CN", fulfillment: "FBA", price: 25, monthlySales: 1000,
  monthlyRevenue: 10000, bsr: 2000, reviews: 500, rating: 4.4, reviewVelocity: null, activeSellers: null, salesTrend90d: null, createdAt: null,
  sellerAgeMonths: null, sponsored: false, ...o,
});

const kitchtic = (rev: number) => row({ asin: "A1", brand: "Kitchtic", sellerCountry: "US", price: 30, monthlyRevenue: rev, reviews: 4000, salesTrend90d: 0.12, sellerAgeMonths: 58 });
const input = (): SellerIntelInput => ({
  now: "2026-12-12T09:00:00.000Z",
  niches: [{
    projectId: "p1", name: "Contenedores", marketplace: "AMAZON_US", products: [{ id: "prod1", name: "Contenedores plegables", stage: "REVIEW" }],
    snapshots: [
      { importId: "i1", at: "2026-11-01T10:00:00.000Z", rows: [
        kitchtic(60000),
        row({ asin: "B1", brand: "FoldEat", price: 25, monthlyRevenue: 40000, reviews: 1900, salesTrend90d: 0.08, sellerAgeMonths: 41 }),
        row({ asin: "C1", brand: "Foldly", price: 24, monthlyRevenue: 2000, reviews: 12, sellerAgeMonths: 11 }),
        row({ asin: "D1", brand: "Trailbox", price: 27, monthlyRevenue: 20000, reviews: 300, salesTrend90d: 0.15, sellerAgeMonths: 23 }),
      ] },
      { importId: "i2", at: "2026-12-01T10:00:00.000Z", rows: [
        kitchtic(60000),
        row({ asin: "B1", brand: "FoldEat", price: 21.25, monthlyRevenue: 40000, reviews: 1900, salesTrend90d: 0.08, sellerAgeMonths: 41 }),
        row({ asin: "D1", brand: "Trailbox", price: 27, monthlyRevenue: 30000, reviews: 300, salesTrend90d: 0.15, sellerAgeMonths: 23 }),
        row({ asin: "E1", brand: "Plegaly", price: 24, monthlyRevenue: 15000, reviews: 140, sellerAgeMonths: 2, createdAt: "2026-10-02" }),
        row({ asin: "F1", brand: "Amazon Basics", seller: "Amazon.com", price: 22, monthlyRevenue: 5000, reviews: 6000 }),
      ] },
    ],
  }],
  ads: [
    { id: "ad1", pageName: "Trailbox Home", domain: "trailbox.com", title: "Fold & go", days: 40, winner: false, variants: 1, angles: ["CONVENIENCE"], offers: [], funnel: "AMAZON", countries: ["US"], missionId: "m1", at: "2026-12-10T00:00:00.000Z" },
    { id: "ad2", pageName: "WalkEasy", domain: "walkeasy.shop", title: "Harness", days: 90, winner: true, variants: 4, angles: [], offers: ["BUNDLE"], funnel: "SHOPIFY", countries: ["US"], missionId: "m1", at: "2026-12-10T00:00:00.000Z" },
  ],
  shops: [],
  catalog: [
    { id: "c1", scanId: "s1", title: "Lick mat", competition: 0.8, detail: "3 ofertas", marketplaces: ["AMAZON_US", "EBAY_US"], listings: 4, amazonRetail: false, verdict: "CANDIDATO", score: 79 },
    { id: "c2", scanId: "s1", title: "Hair roller", competition: 0.19, detail: "40 ofertas · Amazon vende", marketplaces: ["AMAZON_US"], listings: 11, amazonRetail: true, verdict: "VIGILAR", score: 80 },
  ],
  coverage: { meta: true, tiktok: false },
});

describe("Analista de vendedores", () => {
  it("identifies sellers by brand, keeps Amazon apart and matches advertisers to brands", () => {
    expect(sellerKey({ asin: "X", brand: "Amazon Basics", seller: "Amazon.com" }).key).toBe("amazon");
    expect(sellerKey({ asin: "X", brand: "Generic", seller: "Lucky Shop" }).key).toBe("seller-luckyshop");
    expect(sellerKey({ asin: "X1", brand: null, seller: null }).key).toBe("asin-x1");
    expect(sameBrand("Calm", "Calm Paws Co")).toBe(true);
    expect(sameBrand("ChomChom", "ChomChom Club")).toBe(true);
    expect(sameBrand("Pawfect", "Paw Boutique")).toBe(false);
    expect(sameBrand("Purrflow", "Pet deals", "purrflow.com")).toBe(true);
  });

  it("measures who is new, where they invest and whether it works (hand-checked)", () => {
    const r = sellerIntel(input());
    const by = (n: string) => r.sellers.find((s) => s.name === n)!;
    // Plegaly: 2 months, 15 000 / 150 000 = 10 % of the top's revenue → a newcomer that sells
    expect(by("Plegaly")).toMatchObject({ stage: "NUEVO", outcome: "FUNCIONA", totals: { share: 0.1 } });
    // Trailbox: 30 000 / 20 000 − 1 = +50 % between uploads; it runs a Meta ad
    expect(by("Trailbox")).toMatchObject({ outcome: "FUNCIONA", totals: { revenueDelta: 0.5 } });
    expect(by("Trailbox").investments.find((i) => i.channel === "META")).toMatchObject({ level: 1 });
    // FoldEat: 21.25 / 25 − 1 = −15 % price and the same revenue → a cut that did not pay
    expect(by("FoldEat").outcome).toBe("NO_FUNCIONA");
    expect(by("FoldEat").fails[0]).toContain("Bajó el precio 15 %");
    expect(by("FoldEat").investments.find((i) => i.channel === "PRECIO")).toMatchObject({ level: 3 });
    // Foldly: gone from page 1 → does not work, and it was new
    expect(by("Foldly")).toMatchObject({ stage: "NUEVO", outcome: "NO_FUNCIONA" });
    expect(by("Kitchtic").outcome).toBe("FUNCIONA");
    expect(by("Amazon").stage).toBe("AMAZON");
    // no sponsored column and no TikTok search → «sin dato», never «no invierte»
    expect(by("Kitchtic").investments.find((i) => i.channel === "PPC_AMAZON")!.level).toBeNull();
    expect(by("Kitchtic").investments.find((i) => i.channel === "TIKTOK")!.level).toBeNull();
    expect(r.newcomers).toMatchObject({ working: ["Plegaly"], failing: ["Foldly"] });
    expect(r.outsiders.map((o) => o.name)).toEqual(["WalkEasy"]);
  });

  it("scores the niche's competition from its components (hand-checked)", () => {
    const n = sellerIntel(input()).niches[0]!;
    // top 3 = (60 + 40 + 30) / 150 = 0.8667 → 1 · median reviews 1900 → (1900 − 100) / 2900 = 0.6207 · Amazon sells → 1
    // ads: 1 of 4 sellers on Meta = 0.25 → 0.5 (no sponsored column) · price war: median change of [0, −0.15, 0] = 0 → 0
    // new sellers' share 0.10 → 1 − 0.10 / 0.15 = 0.3333 · sellers per listing: no data → left out (weight 90)
    expect(n.components).toEqual({ concentration: 1, moat: 0.6207, amazon: 1, ads: 0.5, hijack: null, priceWar: 0, closedDoor: 0.3333 });
    // (20 + 25 × 0.6207 + 10 + 15 × 0.5 + 0 + 10 × 0.3333) / 90 = 56.3505 / 90 = 62.6
    expect(n.score).toBe(62.6);
    expect(n.level).toBe("ALTA");
    expect(n.missing).toEqual(["vendedores por ficha"]);
    expect(n.entrants).toEqual(["Plegaly", "Amazon"]);
    expect(n.dropped).toEqual(["Foldly"]);
    expect(n.openDoor).toContain("Plegaly");
  });

  it("ranks the contested products and is deterministic", () => {
    const a = sellerIntel(input()), b = sellerIntel(input());
    expect(a.inputHash).toBe(b.inputHash);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    // hair roller: 1 − 0.19 = 81 → more contested than our niche (62.6) and the lick mat (20)
    expect(a.contested.map((c) => [c.name, c.competition])).toEqual([["Hair roller", 81], ["Contenedores plegables", 62.6], ["Lick mat", 20]]);
    expect(a.summary).toMatchObject({ sellers: 6, newSellers: 2, works: 3, fails: 2, amazon: 1, highCompetition: 1 });
  });
});

describe("Analista de vendedores · nichos repetidos", () => {
  it("counts the same page 1 uploaded into several niches once and joins their uploads", () => {
    const base = input();
    const [w1, w2] = base.niches[0]!.snapshots;
    const copyA = { projectId: "p2", name: "Prueba E2E contenedores", marketplace: "AMAZON_US", products: [], snapshots: [{ ...w1!, importId: "i3", at: "2026-11-05T10:00:00.000Z" }] };
    const copyB = { projectId: "p3", name: "Contenedores (copia)", marketplace: "AMAZON_US", products: [], snapshots: [{ ...w2!, importId: "i4", at: "2026-12-02T10:00:00.000Z" }] };
    const original = { ...base.niches[0]!, snapshots: [w1!] };
    const r = sellerIntel({ ...base, niches: [copyA, original, copyB] });
    // one niche: the representative without a test name and with the most uploads; w1 twice → once, w2 from the copy
    expect(r.niches.map((n) => [n.name, n.snapshots])).toEqual([["Contenedores", 2]]);
    expect(r.niches[0]!.score).toBe(62.6);
    expect(r.sellers.find((s) => s.name === "Kitchtic")!.listings).toHaveLength(1);
    expect(r.dataNotes[0]).toContain("2 nicho(s) más");
  });
});
