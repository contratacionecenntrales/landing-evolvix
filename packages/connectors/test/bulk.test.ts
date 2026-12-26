import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { SANDBOX_CANDIDATES, type CandidateInput } from "@evolvix/gatekeeper";
import { BULK_COLUMNS, candidatesToBulkCsv, parseBulkCandidates } from "../src/index.js";

const fixture = readFileSync(fileURLToPath(new URL("../fixtures/bulk/candidatos-sandbox.csv", import.meta.url)), "utf8");
// competitor ASINs are not part of the flat template
const withoutAsin = (c: CandidateInput): CandidateInput => ({ ...c, signals: { ...c.signals, competitors: c.signals.competitors.map(({ asin: _a, ...x }) => x) } });

describe("bulk candidate file (análisis masivo)", () => {
  it("round trip: the template written from the SANDBOX candidates parses back to the same inputs", () => {
    const csv = candidatesToBulkCsv(SANDBOX_CANDIDATES);
    const p = parseBulkCandidates(csv);
    expect(p.errors).toEqual([]);
    expect(p.unknownColumns).toEqual([]);
    expect(p.candidates).toEqual(SANDBOX_CANDIDATES.map(withoutAsin));
    // one row per candidate × marketplace, grouped back by id
    expect(p.rows).toBe(SANDBOX_CANDIDATES.reduce((s, c) => s + c.markets.length, 0));
    expect(p.sourceRows[0]).toEqual([2, 3, 4, 5, 6]);
  });

  it("EU locale with ; and decimal commas, Spanish headers, rates with % and tariffs above 100 %", () => {
    const silicone = SANDBOX_CANDIDATES[0]!;
    const us = candidatesToBulkCsv([silicone]).split("\n");
    const header = us[0]!.split(",").map((h) => (h === "price" ? "precio" : h === "weight_kg" ? "peso_kg" : h));
    const row = parseCsvLine(us[1]!);
    const at = (k: string) => BULK_COLUMNS.findIndex((c) => c.key === k);
    row[at("price")] = "24,99";                // EU decimal comma
    row[at("duty_rate")] = "3,4 %";            // percentage with sign → 0.034
    row[at("extra_tariff")] = "1,45";          // a fraction above 1: 145 % (Section 301), not 1.45 %
    row[at("weight_kg")] = "0,55";
    const text = [header.join(";"), row.map((c) => (c.includes(";") ? `"${c}"` : c)).join(";")].join("\n").replace(/(\d)\.(\d)/g, "$1,$2");
    const p = parseBulkCandidates(text);
    expect(p.locale).toBe("EU");
    expect(p.delimiter).toBe(";");
    expect(p.errors).toEqual([]);
    const m = p.candidates[0]!.markets[0]!;
    expect(m.sellingPrice).toBe(24.99);
    expect(m.dutyRate).toBeCloseTo(0.034, 12);
    expect(m.additionalTariffRate).toBe(1.45);
    expect(p.candidates[0]!.product.dimensions.weightKg).toBe(0.55);
  });

  it("row-level errors: the bad candidate is excluded with its row and reason, the rest go through", () => {
    const p = parseBulkCandidates(fixture);
    expect(p.candidates).toHaveLength(60);
    expect(p.errors.map((e) => [e.candidateId, e.row])).toEqual([["blk-broken-marketplace", 122], ["blk-broken-weight", 123], ["blk-broken-ddp", 124]]);
    expect(p.errors[0]!.message).toMatch(/AMAZON_MX/);
    expect(p.errors[1]!.message).toMatch(/weightKg/);
    expect(p.errors[2]!.message).toMatch(/DDP requires ddpTransitDays/);
  });

  it("conflicting candidate values across rows, missing columns and unknown headers are reported, never guessed", () => {
    const lines = candidatesToBulkCsv([SANDBOX_CANDIDATES[0]!]).trim().split("\n");
    const cells = parseCsvLine(lines[2]!);
    cells[BULK_COLUMNS.findIndex((c) => c.key === "unit_cost")] = "9.99";
    const conflict = parseBulkCandidates([lines[0], lines[1], cells.map((c) => (/[,"]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(",")].join("\n"));
    expect(conflict.candidates).toEqual([]);
    expect(conflict.errors[0]).toMatchObject({ row: 3, candidateId: "sbx-silicone-containers" });
    expect(conflict.errors[0]!.message).toMatch(/unit_cost: valores distintos/);

    const missing = parseBulkCandidates("id,name,color\nx,y,red\n");
    expect(missing.missingColumns).toEqual(["marketplace", "price"]);
    expect(missing.unknownColumns).toEqual(["color"]);
    expect(missing.errors[0]!.message).toMatch(/Faltan columnas obligatorias/);
  });
});

/** Minimal CSV line split for test editing (quotes aware). */
function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "", q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === ",") { out.push(cur); cur = ""; }
    else cur += ch;
  }
  out.push(cur);
  return out;
}
