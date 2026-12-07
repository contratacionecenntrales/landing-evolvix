import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { calibratePolicy } from "@evolvix/gatekeeper";
import { LAUNCH_COLUMNS, launchOutcomesToCsv, parseBulkCandidates, parseLaunchOutcomes } from "../src/index.js";

const fixture = (p: string) => readFileSync(new URL(`../fixtures/${p}`, import.meta.url), "utf8");

describe("launch results CSV", () => {
  it("reads the SANDBOX launches without errors and round-trips", () => {
    const r = parseLaunchOutcomes(fixture("launches/lanzamientos-sandbox.csv"));
    expect(r.errors).toEqual([]);
    expect(r.rows).toHaveLength(24);
    expect(r.rows[0]).toMatchObject({ row: 2, product: "blk-silicone-lids-global-sea", outcome: { marketplace: "AMAZON_US", observedDays: 230, unitsSold: 3929, netMargin: 0.3538, tacos: 0.09 } });
    const again = parseLaunchOutcomes(launchOutcomesToCsv(r.rows));
    expect(again.rows.map((x) => x.outcome)).toEqual(r.rows.map((x) => x.outcome));
  });

  it("accepts Spanish headers, EU numbers and percentages", () => {
    const csv = [
      "producto;marketplace;fecha_lanzamiento;dias_observados;unidades_vendidas;precio_medio;margen_neto;tacos;valoracion;discontinuado",
      "Tapas de silicona;amazon_de;2026-05-01;120;1.250;24,99;31,5 %;12 %;4,4;no",
    ].join("\n");
    const r = parseLaunchOutcomes(csv);
    expect(r.errors).toEqual([]);
    expect(r.rows[0]!.outcome).toMatchObject({ marketplace: "AMAZON_DE", unitsSold: 1250, avgSellingPrice: 24.99, netMargin: 0.315, tacos: 0.12, rating: 4.4, discontinued: false });
  });

  it("reports each bad row with its reason and never guesses", () => {
    const head = LAUNCH_COLUMNS.slice(0, 8).map((c) => c.key).join(",");
    const csv = [
      head,
      "p1,AMAZON_US,2026-05-01,90,900,20,0.3,0.1",
      "p1,AMAZON_US,2026-05-01,90,900,20,0.3,0.1",   // duplicate
      "p2,AMAZON_US,01/05/2026,90,900,20,0.3,0.1",   // date format
      "p3,AMAZON_MARS,2026-05-01,90,900,20,0.3,0.1", // marketplace
      "p4,AMAZON_US,2026-05-01,90,,20,0.3,0.1",      // missing units
      "p5,AMAZON_US,2026-05-01,90,900,20,abc,0.1",   // not a number
    ].join("\n");
    const r = parseLaunchOutcomes(csv);
    expect(r.rows.map((x) => x.product)).toEqual(["p1"]);
    expect(r.errors.map((e) => e.row)).toEqual([3, 4, 5, 6, 7]);
    expect(r.errors[0]!.message).toMatch(/Repetido/);
    expect(r.errors[1]!.message).toMatch(/AAAA-MM-DD/);
    expect(r.errors[3]!.message).toMatch(/falta «units_sold»/);
    expect(r.errors[4]!.message).toMatch(/«net_margin» no es un valor válido/);
    expect(parseLaunchOutcomes("product,marketplace\np1,AMAZON_US").errors[0]!.message).toMatch(/Faltan columnas obligatorias: launched_at/);
  });

  it("the SANDBOX story: competition predicts, margins were optimistic, no proven winner gets knocked out", () => {
    const bulk = parseBulkCandidates(fixture("bulk/candidatos-sandbox.csv"));
    const launches = parseLaunchOutcomes(fixture("launches/lanzamientos-sandbox.csv"));
    const records = launches.rows.map((r) => ({ id: r.product, input: bulk.candidates.find((c) => c.id === r.product)!, outcome: r.outcome }));
    const res = calibratePolicy(records, { evaluatedAt: "2026-12-07T00:00:00Z" });
    expect(res.sample).toMatchObject({ mature: 22, immature: 2, classes: { WINNER: 9, MARGINAL: 5, LOSER: 8 } });
    expect(res.metrics.find((m) => m.id === "M02_COMPETITION")!.signal).toBe("INFORMATIVE");
    expect(res.forecast.netMargin.bias).toBeLessThan(-0.05);
    const p = res.proposal!;
    expect(p.policy.weights.M02_COMPETITION).toBe(12);
    expect(p.policy.unitEconomics.minNetMargin).toBe(0.305);
    expect(p.changes.find((c) => c.path === "unitEconomics.minNetMargin")!.reason).toMatch(/no rechazar a ningún ganador/);
    expect(p.backtest.verdictChanges.every((c) => c.outcome !== "WINNER")).toBe(true);
    expect(p.backtest.proposed.losersRejected).toBeGreaterThan(p.backtest.base.losersRejected);
  });
});
