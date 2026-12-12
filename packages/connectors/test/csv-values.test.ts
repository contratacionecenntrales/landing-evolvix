import { describe, expect, it } from "vitest";
import { detectDelimiter, parseCsv } from "../src/csv.js";
import { detectNumberLocale, normalizeHeader, parseBoolean, parseNumber, parsePercent } from "../src/values.js";

describe("parseCsv", () => {
  it("handles quotes, escaped quotes, embedded newlines, CRLF and BOM", () => {
    const t = parseCsv('﻿a,b,c\r\n1,"x, ""y""",3\r\n2,"multi\nline",\r\n');
    expect(t.headers).toEqual(["a", "b", "c"]);
    expect(t.rows).toEqual([["1", 'x, "y"', "3"], ["2", "multi\nline", ""]]);
  });
  it("auto-detects ; and tab delimiters (EU exports)", () => {
    expect(detectDelimiter("a;b;c\n1;2;3")).toBe(";");
    expect(detectDelimiter("a\tb\n1\t2")).toBe("\t");
    expect(parseCsv('Price;Title\n"12,50";"a;b"').rows).toEqual([["12,50", "a;b"]]);
  });
  it("skips blank lines and pads short rows", () => {
    expect(parseCsv("a,b\n\n1\n").rows).toEqual([["1", ""]]);
  });
  it("throws on unterminated quotes", () => {
    expect(() => parseCsv('a\n"oops')).toThrow(/unterminated/);
  });
});

describe("parseNumber", () => {
  it.each([
    ["$1,234.56", 1234.56], ["1.234,56 €", 1234.56], ["£12", 12], ["12,5", 12.5], ["1,234", 1234],
    ["1.234.567", 1234567], ["12.99", 12.99], ["1.2K", 1200], ["3M", 3e6], ["> 1,000", 1000],
    ["(12.5)", -12.5], ["-3%", -3], ["  42 ", 42], ["USD 9.99", 9.99],
  ])("%s → %d", (raw, expected) => {
    expect(parseNumber(raw)).toBeCloseTo(expected, 10);
  });
  it.each(["", "-", "N/A", "null", "—"])("empty marker %j → null", (raw) => {
    expect(parseNumber(raw)).toBeNull();
  });
  it("throws on text", () => {
    expect(() => parseNumber("abc")).toThrow();
    expect(() => parseNumber("1,2,3")).toThrow();
  });
});

describe("parsePercent / parseBoolean / normalizeHeader", () => {
  it("percent to fraction", () => {
    expect(parsePercent("12%")).toBeCloseTo(0.12);
    expect(parsePercent("-6%")).toBeCloseTo(-0.06);
    expect(parsePercent("45")).toBeCloseTo(0.45);
    expect(parsePercent("0.3")).toBeCloseTo(0.3);
  });
  it("booleans", () => {
    expect(parseBoolean("Yes")).toBe(true);
    expect(parseBoolean("sí")).toBe(true);
    expect(parseBoolean("No")).toBe(false);
    expect(parseBoolean("")).toBeNull();
    expect(() => parseBoolean("maybe")).toThrow();
  });
  it("headers", () => {
    expect(normalizeHeader("Price  $")).toBe("price");
    expect(normalizeHeader("H10 PPC Sugg. Bid")).toBe("h10ppcsuggbid");
    expect(normalizeHeader("Categoría")).toBe("categoria");
  });
});

describe("number locale", () => {
  it("explicit locale resolves ambiguous thousands", () => {
    expect(parseNumber("2.034", "EU")).toBe(2034);
    expect(parseNumber("2.034", "US")).toBeCloseTo(2.034);
    expect(parseNumber("1,234", "US")).toBe(1234);
    expect(parseNumber("29,99", "EU")).toBeCloseTo(29.99);
  });
  it("detects locale from the file's cells", () => {
    expect(detectNumberLocale(["29,99", "2.034", "61.000,00 €"])).toBe("EU");
    expect(detectNumberLocale(["$29.99", "2,034", "$61,000.00"])).toBe("US");
    expect(detectNumberLocale(["1", "2"], ";")).toBe("EU");
    expect(detectNumberLocale(["1", "2"], ",")).toBe("US");
  });
});
