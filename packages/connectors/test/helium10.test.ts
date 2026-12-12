import { describe, expect, it } from "vitest";
import {
  buildSignals, createHelium10Client, detectReport, Helium10NotConfiguredError, Helium10ParseError,
  mergeKeywords, parseHelium10, readSandboxFixture, ApiHelium10Client,
} from "../src/index.js";
import { parseCsv } from "../src/csv.js";

const XRAY = readSandboxFixture("xray-silicone-containers.csv");
const CEREBRO = readSandboxFixture("cerebro-silicone-containers.csv");
const MAGNET = readSandboxFixture("magnet-silicone-containers.csv");
const BLACKBOX = readSandboxFixture("blackbox-kitchen.csv");

describe("report detection", () => {
  it.each([
    [XRAY, "XRAY"], [CEREBRO, "CEREBRO"], [MAGNET, "MAGNET"], [BLACKBOX, "BLACK_BOX"],
  ])("detects fixture %#", (content, expected) => {
    expect(detectReport(parseCsv(content).headers).report).toBe(expected);
  });
  it("returns null for unrelated files", () => {
    expect(detectReport(["Name", "Email", "Phone"]).report).toBeNull();
  });
});

describe("Xray parsing", () => {
  const r = parseHelium10(XRAY, { fileName: "xray.csv", expected: "XRAY" });
  it("maps headers and normalises values", () => {
    expect(r.report).toBe("XRAY");
    expect(r.rows).toHaveLength(11);
    expect(r.rejected).toHaveLength(0);
    const first = r.rows[0]!.data;
    expect(first).toMatchObject({
      asin: "B0C7K2M4QX", brand: "Kitchtic", price: 29.99, monthlySales: 2034, monthlyRevenue: 61000,
      bsr: 1240, reviews: 4210, rating: 4.4, activeSellers: 1, fbaFees: 6.12, fulfillment: "FBA",
    });
    expect(first.salesTrend90d).toBeCloseTo(0.12);
    expect(r.headerMap["Price  $"]).toBe("price");
    expect(r.fileSha256).toMatch(/^[a-f0-9]{64}$/);
  });
  it("reports ignored columns", () => {
    expect(r.unmappedHeaders).toEqual(expect.arrayContaining(["URL", "Dimensions", "Weight"]));
  });
  it("rejects rows with invalid data but keeps the rest", () => {
    const bad = XRAY.replace("B0D5L8K3TF", "NOTANASIN").replace('"$7,300.00"', "abc");
    const out = parseHelium10(bad, { fileName: "x.csv" });
    expect(out.rows).toHaveLength(9);
    expect(out.rejected.map((x) => x.line)).toEqual([9, 11]);
    expect(out.rejected[0]!.errors[0]).toMatch(/monthlyRevenue/);
    expect(out.warnings.some((w) => w.includes("rechazada"))).toBe(true);
  });
  it("de-duplicates ASINs keeping the first line", () => {
    const lines = XRAY.trimEnd().split("\n");
    const out = parseHelium10([...lines, lines[1]!].join("\n"), { fileName: "x.csv" });
    expect(out.rows).toHaveLength(11);
    expect(out.warnings.some((w) => w.includes("se conserva la línea 2"))).toBe(true);
  });
  it("accepts JSON exports", () => {
    const json = JSON.stringify(r.rows.map((x) => x.raw));
    const out = parseHelium10(json, { fileName: "xray.json", expected: "XRAY" });
    expect(out.format).toBe("JSON");
    expect(out.rows.map((x) => x.data)).toEqual(r.rows.map((x) => x.data));
  });
  it("accepts EU-locale semicolon exports", () => {
    const eu = "ASIN;Price  €;Sales;Revenue;Review Count;Ratings;Display Order;Active Sellers\n" +
      "B0C7K2M4QX;29,99;2.034;61.000,00 €;4.210;4,4;1;1\n";
    const out = parseHelium10(eu, { fileName: "eu.csv", expected: "XRAY" });
    expect(out.numberLocale).toBe("EU");
    expect(out.rows[0]!.data).toMatchObject({ price: 29.99, monthlySales: 2034, monthlyRevenue: 61000, reviews: 4210, rating: 4.4 });
  });
});

describe("slot routing (each file to its owner)", () => {
  it("refuses a Cerebro file dropped into the Xray slot", () => {
    expect(() => parseHelium10(CEREBRO, { fileName: "c.csv", expected: "XRAY" }))
      .toThrow(/parece un export de Cerebro/);
  });
  it("refuses a file missing required columns", () => {
    expect(() => parseHelium10("ASIN,Price\nB0C7K2M4QX,10", { fileName: "x.csv", expected: "XRAY" }))
      .toThrow(Helium10ParseError);
  });
  it("refuses unknown files without a slot", () => {
    expect(() => parseHelium10("a,b\n1,2", { fileName: "x.csv" })).toThrow(/no se reconoce/);
  });
  it("refuses empty files", () => {
    expect(() => parseHelium10("", { fileName: "x.csv" })).toThrow(/vacío/);
  });
});

describe("Cerebro / Magnet / Black Box parsing", () => {
  it("Cerebro extracts bids, volumes and per-ASIN organic ranks", () => {
    const r = parseHelium10(CEREBRO, { fileName: "c.csv", expected: "CEREBRO" });
    expect(r.rows).toHaveLength(6);
    expect(r.rows[0]!.data).toMatchObject({ keyword: "collapsible food containers", searchVolume: 18200, suggestedBid: 0.92, iqScore: 1113, amazonRecommended: true });
    expect(r.rows[0]!.asinRanks).toEqual({ B0C7K2M4QX: 1, B0B1R8TQ2N: 4, B0CJ4H9W2R: 11 });
    expect(r.rows[5]!.data.suggestedBid).toBeNull(); // "-" in export
    expect(r.unmappedHeaders).not.toContain("B0C7K2M4QX");
  });
  it("Magnet", () => {
    const r = parseHelium10(MAGNET, { fileName: "m.csv", expected: "MAGNET" });
    expect(r.rows).toHaveLength(5);
    expect(r.rows[1]!.data).toMatchObject({ keyword: "collapsible food storage containers", searchVolume: 3900, smartComplete: true, wordCount: 4 });
  });
  it("Black Box", () => {
    const r = parseHelium10(BLACKBOX, { fileName: "b.csv", expected: "BLACK_BOX" });
    expect(r.rows).toHaveLength(6);
    expect(r.rows[4]!.data).toMatchObject({ asin: "B0D3Z9V1MA", monthlyRevenue: 44100, sizeTier: "Large Bulky", weightLb: 6.8 });
    expect(r.rows[4]!.data.priceTrend90d).toBeCloseTo(-0.05);
  });
});

describe("buildSignals", () => {
  const xray = parseHelium10(XRAY, { fileName: "x.csv" }).rows;
  const cerebro = parseHelium10(CEREBRO, { fileName: "c.csv" }).rows;
  const magnet = parseHelium10(MAGNET, { fileName: "m.csv" }).rows;

  it("competitors = top 10 by revenue; monthlyUnits = their mean sales", () => {
    const b = buildSignals({ xray, establishedBrands: ["Kitchtic", "Stuff4Kitchen"] });
    expect(b.signals.competitors).toHaveLength(10);
    expect(b.signals.competitors!.map((c) => c.asin)).not.toContain("B0D9X2C4UV"); // 11th by revenue
    const top10Sales = [2034, 1521, 783, 1023, 697, 210, 455, 261, 276, 267];
    expect(b.signals.monthlyUnits).toBe(Math.round(top10Sales.reduce((a, c) => a + c, 0) / 10));
    expect(b.signals.competitors!.filter((c) => c.isEstablishedBrand).map((c) => c.asin)).toEqual(["B0C7K2M4QX", "B0BXV5P1LM"]);
    expect(b.provenance.competitors).toBe("Xray");
  });
  it("detects Amazon Retail from seller / fulfilment", () => {
    const amz = xray.map((r, i) => (i === 2 ? { ...r, data: { ...r.data, seller: "Amazon.com" } } : r));
    expect(buildSignals({ xray: amz }).signals.competitors!.filter((c) => c.isAmazonRetail)).toHaveLength(1);
  });
  it("merges Cerebro + Magnet keywords (max volume, Cerebro bid wins)", () => {
    const k = mergeKeywords(cerebro, magnet);
    const main = k.find((x) => x.keyword === "collapsible food containers")!;
    expect(main.cpc).toBe(0.92); // Cerebro 0.92 over Magnet 0.95
    const silicone = k.find((x) => x.keyword === "silicone food storage containers")!;
    expect(silicone.searchVolume).toBe(15400); // Magnet volume is higher
    expect(k.find((x) => x.keyword === "foldable food containers")!.cpc).toBe(0.83); // Magnet only
    expect(k.find((x) => x.keyword === "collapsible bowls with lids")!.cpc).toBe(0); // no bid anywhere
    expect(k.map((x) => x.searchVolume)).toEqual([...k.map((x) => x.searchVolume)].sort((a, b) => b - a));
  });
  it("lists what Helium 10 cannot provide", () => {
    const b = buildSignals({ xray, cerebro, magnet });
    expect(b.missing.sort()).toEqual(["bsr365dAvg", "bsr90dAvg", "monthlySales12m", "ppcConversionRate"]);
    expect(buildSignals({}).missing).toHaveLength(7);
  });
});

describe("client adapters", () => {
  it("defaults to SANDBOX and parses fixtures through the real pipeline", async () => {
    const c = createHelium10Client({});
    expect(c.mode).toBe("SANDBOX");
    const r = await c.fetchReport("CEREBRO", { marketplace: "AMAZON_US" });
    expect(r.rows.length).toBeGreaterThan(0);
  });
  it("LIVE adapter fails explicitly instead of faking data", async () => {
    const c = createHelium10Client({ EVOLVIX_MODE: "LIVE", HELIUM10_API_KEY: "k" });
    expect(c.mode).toBe("LIVE");
    await expect(c.fetchReport("XRAY", { marketplace: "AMAZON_US" })).rejects.toThrow(Helium10NotConfiguredError);
    expect(() => new ApiHelium10Client("")).toThrow(Helium10NotConfiguredError);
  });
});
