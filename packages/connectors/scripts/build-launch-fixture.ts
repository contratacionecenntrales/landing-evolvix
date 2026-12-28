/**
 * Builds fixtures/launches/lanzamientos-sandbox.csv: SANDBOX launch results for the learning loop (F10·E2).
 * 25 candidates of the SANDBOX batch (fixtures/bulk) as if Evolvix had launched them, with fixed arithmetic
 * from the Gatekeeper's own prediction (no randomness). The story is representative, NOT real data:
 *  - forecasts are optimistic by 2-3 pp of margin (fees, storage and returns underestimated) and much more in
 *    saturated niches, where a price war erodes price and margin and advertising eats the rest;
 *  - competition (M02) separates winners from losers; a high predicted margin alone does not.
 * Data cut-off 2026-11-30; two launches are too recent (< 60 days) and must not count yet.
 *   npx tsx packages/connectors/scripts/build-launch-fixture.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { evaluateCandidate, type LaunchOutcome } from "@evolvix/gatekeeper";
import { launchOutcomesToCsv, parseBulkCandidates } from "../src/index.js";

const CUTOFF = Date.parse("2026-11-30T00:00:00Z");
const DAYS_PER_MONTH = 30.4375;

// id, launched, monthly units, margin erosion (fraction), price factor, TACoS, rating, extra return rate, landed factor, discontinued
type Spec = [string, string, number, number, number, number, number, number, number, boolean?];
const SPECS: Spec[] = [
  // winners: uncrowded niches, the forecast holds within 2-3.5 pp
  ["blk-silicone-lids-global-sea", "2026-04-14", 520, 0.02, 0.98, 0.09, 4.6, 0.005, 1.02],
  ["blk-silicone-lids-us-ddp", "2026-05-05", 410, 0.025, 0.97, 0.1, 4.5, 0.005, 1.0],
  ["blk-silicone-lids-us-sea", "2026-06-02", 360, 0.03, 0.97, 0.11, 4.5, 0.01, 1.03],
  ["blk-spice-rack-global-sea", "2026-05-19", 240, 0.02, 0.99, 0.1, 4.4, 0.005, 1.02],
  ["blk-slow-feeder-global-sea", "2026-04-28", 450, 0.025, 0.98, 0.1, 4.3, 0.01, 1.02],
  ["blk-car-organizer-global-sea", "2026-06-16", 230, 0.03, 0.97, 0.12, 4.3, 0.01, 1.03],
  ["blk-ice-roller-global-sea", "2026-05-26", 380, 0.03, 0.97, 0.11, 4.4, 0.01, 1.02],
  ["blk-ice-roller-us-ddp", "2026-06-30", 300, 0.035, 0.96, 0.12, 4.4, 0.01, 1.0],
  ["blk-pet-hair-roller-global-sea", "2026-04-21", 610, 0.03, 0.97, 0.12, 4.5, 0.01, 1.02],
  // losers: saturated or commoditised niches (price war, heavy advertising), and two weak products
  ["blk-insulated-tumbler-global-sea", "2026-05-12", 210, 0.12, 0.86, 0.26, 4.2, 0.01, 1.04],
  ["blk-insulated-tumbler-us-sea", "2026-04-07", 180, 0.13, 0.85, 0.24, 4.1, 0.01, 1.05, true],
  ["blk-insulated-tumbler-us-ddp", "2026-06-09", 170, 0.12, 0.86, 0.25, 4.2, 0.01, 1.0],
  ["blk-resistance-bands-us-air", "2026-05-05", 140, 0.08, 0.9, 0.22, 4.2, 0.015, 1.06],
  ["blk-resistance-bands-us-sea", "2026-04-14", 160, 0.09, 0.9, 0.27, 4.3, 0.015, 1.05],
  ["blk-led-desk-lamp-global-sea", "2026-06-23", 45, 0.07, 0.93, 0.21, 3.9, 0.04, 1.06],
  ["blk-baby-teether-us-sea", "2026-07-07", 70, 0.06, 0.95, 0.2, 4.0, 0.03, 1.04],
  ["blk-bamboo-board-global-sea", "2026-05-26", 38, 0.05, 0.95, 0.18, 4.3, 0.01, 1.05, true],
  // marginal: they sell, but advertising or volume keeps them below the winner bar
  ["blk-resistance-bands-global-sea", "2026-07-14", 260, 0.06, 0.94, 0.25, 4.3, 0.01, 1.04],
  ["blk-pet-hair-roller-us-sea", "2026-07-21", 330, 0.04, 0.95, 0.24, 4.4, 0.01, 1.03],
  ["blk-car-organizer-us-sea", "2026-08-04", 120, 0.04, 0.96, 0.15, 4.2, 0.01, 1.03],
  ["blk-baby-teether-global-sea", "2026-07-28", 130, 0.05, 0.96, 0.14, 4.1, 0.02, 1.03],
  ["blk-ice-roller-us-sea", "2026-08-11", 140, 0.035, 0.97, 0.12, 4.4, 0.01, 1.02],
  // too recent: < 60 days observed at the cut-off
  ["blk-spice-rack-us-sea", "2026-10-21", 90, 0.03, 0.97, 0.18, 4.2, 0.01, 1.03],
  ["blk-pet-hair-roller-us-ddp", "2026-11-02", 200, 0.03, 0.97, 0.16, 4.5, 0.01, 1.0],
];

const root = fileURLToPath(new URL("..", import.meta.url));
const bulk = parseBulkCandidates(readFileSync(`${root}fixtures/bulk/candidatos-sandbox.csv`, "utf8"));
const r4 = (x: number) => Math.round(x * 10000) / 10000;
const r2 = (x: number) => Math.round(x * 100) / 100;

const rows = SPECS.map(([id, launched, monthly, erosion, priceF, tacos, rating, retAdd, landedF, discontinued]) => {
  const c = bulk.candidates.find((x) => x.id === id);
  if (!c) throw new Error(`candidate ${id} not in the SANDBOX batch`);
  const ue = evaluateCandidate(c, { evaluatedAt: launched }).unitEconomics[c.primaryMarketplace]!;
  const market = c.markets.find((m) => m.marketplace === c.primaryMarketplace)!;
  const observedDays = Math.floor((CUTOFF - Date.parse(`${launched}T00:00:00Z`)) / 86_400_000);
  const netMargin = r4(ue.netMargin - erosion);
  const landed = ue.landed.total * landedF;
  const outcome: LaunchOutcome = {
    marketplace: c.primaryMarketplace,
    launchedAt: `${launched}T00:00:00.000Z`,
    observedDays,
    unitsSold: Math.round((monthly * observedDays) / DAYS_PER_MONTH),
    avgSellingPrice: r2(ue.grossPrice * priceF),
    netMargin,
    tacos,
    roi: r4((netMargin * ue.netRevenue * priceF) / landed),
    acos: r4(tacos * 1.7),
    rating,
    returnRate: r4(market.returnRate + retAdd),
    landedCostPerUnit: r2(landed),
    ...(discontinued ? { discontinued } : {}),
  };
  return { product: id, outcome };
});

writeFileSync(`${root}fixtures/launches/lanzamientos-sandbox.csv`, launchOutcomesToCsv(rows));
console.log(`fixtures/launches/lanzamientos-sandbox.csv · ${rows.length} lanzamientos`);
