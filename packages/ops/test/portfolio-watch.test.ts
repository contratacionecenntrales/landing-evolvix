import { describe, expect, it } from "vitest";
import {
  evaluatePortfolio, MAGNESIUM_GUMMIES, NECK_FAN, PORTFOLIO_POLICY, SILICONE_CONTAINERS, type CandidateInput, type PortfolioResult,
} from "@evolvix/gatekeeper";
import { OPS_POLICY, portfolioAlerts, type Notification, type PortfolioWatchPort } from "../src/index.js";
import { sandboxOps } from "./helpers.js";

const AT = "2026-12-07T00:00:00.000Z";
const price = (c: CandidateInput, f: number): CandidateInput => ({ ...c, markets: c.markets.map((m) => ({ ...m, sellingPrice: m.sellingPrice * f })) });
const cost = (c: CandidateInput, f: number): CandidateInput => ({ ...c, sourcing: { ...c.sourcing, unitCost: c.sourcing.unitCost * f } });
const run = (cs: CandidateInput[]) => evaluatePortfolio(cs, { evaluatedAt: AT });
const ids = [SILICONE_CONTAINERS.id, MAGNESIUM_GUMMIES.id, NECK_FAN.id];
const ctx = { portfolioRunId: "pf-2", productIds: ids };
const kinds = (a: Array<{ kind: string; productId: string }>) => a.map((x) => `${x.kind}:${x.productId}`).sort();

describe("portfolioAlerts (weekly stress watch, pure)", () => {
  // round 1: silicone (cushion 18,1 %) and gummies (33,2 %) are finalists; the neck fan is knocked out
  const first = run([SILICONE_CONTAINERS, MAGNESIUM_GUMMIES, NECK_FAN]);

  it("finalist lost, eroded cushion and thin cushion, each with the numbers of both rounds", () => {
    // round 2: silicone cost +40 % (cushion 5,9 %, fails the stress round) · gummies −10 % price (cushion 25,8 %)
    // · neck fan +25 % price (clears the floors, cushion 3,5 %)
    const second = run([cost(SILICONE_CONTAINERS, 1.4), price(MAGNESIUM_GUMMIES, 0.9), price(NECK_FAN, 1.25)]);
    const a = portfolioAlerts(first, second, ctx);
    expect(kinds(a)).toEqual([
      "CUSHION_ERODED:sbx-magnesium-gummies", "CUSHION_THIN:sbx-neck-fan", "CUSHION_THIN:sbx-silicone-containers", "FINALIST_LOST:sbx-silicone-containers",
    ]);
    const lost = a.find((x) => x.kind === "FINALIST_LOST")!;
    // eliminated in the stress round (not a knockout) → WARNING; the finalist alert replaces erosion/scenario alerts for it
    expect(lost).toMatchObject({ severity: "WARNING", stateful: false, data: { eliminatedIn: "STRESS", portfolioRunId: "pf-2", rankFrom: 2 } });
    const eroded = a.find((x) => x.kind === "CUSHION_ERODED")!;
    // 0,3319 − 0,2577 = 0,0742 ≥ 0,03
    expect(eroded.data).toMatchObject({ priceCushionFrom: 0.3319, priceCushionTo: 0.2577 });
    expect(eroded.title).toMatch(/7,4 pp/);
    const thin = a.find((x) => x.kind === "CUSHION_THIN" && x.productId === NECK_FAN.id)!;
    expect(thin).toMatchObject({ stateful: true, severity: "WARNING", data: { maxPriceDrop: 0.0345, floor: PORTFOLIO_POLICY.rounds.minPriceDropCushion } });
  });

  it("a scenario it used to hold breaks while it stays finalist; knocked-out products get no cushion alert", () => {
    // silicone cost +30 %: still finalist (cushion 9,0 %) but now breaks the price war
    const second = run([cost(SILICONE_CONTAINERS, 1.3), MAGNESIUM_GUMMIES, NECK_FAN]);
    const a = portfolioAlerts(first, second, ctx);
    expect(kinds(a)).toEqual(["CUSHION_ERODED:sbx-silicone-containers", "SCENARIO_BROKEN:sbx-silicone-containers"]);
    expect(a.find((x) => x.kind === "SCENARIO_BROKEN")!.data).toMatchObject({ scenarios: ["PRICE_WAR"] });
  });

  it("first round: only states (nothing to compare); products outside the round are ignored; thresholds come from the policy", () => {
    expect(portfolioAlerts(null, first, ctx)).toEqual([]);
    const second = run([cost(SILICONE_CONTAINERS, 1.4), price(MAGNESIUM_GUMMIES, 0.9), NECK_FAN]);
    expect(kinds(portfolioAlerts(first, second, { portfolioRunId: "x", productIds: [SILICONE_CONTAINERS.id] })))
      .toEqual(["CUSHION_THIN:sbx-silicone-containers", "FINALIST_LOST:sbx-silicone-containers"]);
    const lax = { ...OPS_POLICY, portfolioWatch: { priceCushionDropPts: 0.1, costCushionDropPts: 0.5 } };
    expect(kinds(portfolioAlerts(first, second, ctx, lax)).some((k) => k.startsWith("CUSHION_ERODED"))).toBe(false);
  });
});

describe("OpsService.portfolioWatch", () => {
  /** Port over a fixed list of rounds (each call = the next pipeline round). */
  function rounds(list: CandidateInput[][]): PortfolioWatchPort {
    let prev: { id: string; result: PortfolioResult } | null = null;
    let i = 0;
    return {
      async pipelineRound() {
        const cs = list[i++];
        if (!cs) return null;
        const result = run(cs);
        const out = { portfolioRunId: `pf-${i}`, previousRunId: prev?.id ?? null, result, previous: prev?.result ?? null, productIds: cs.map((c) => c.id) };
        prev = { id: out.portfolioRunId, result };
        return out;
      },
    };
  }

  it("alerts are stored, deduped and notified; stateful ones close when the cushion recovers; marketplace alerts are untouched", async () => {
    const sent: Notification[] = [];
    const { ops, store } = await sandboxOps({
      portfolio: rounds([
        [SILICONE_CONTAINERS, MAGNESIUM_GUMMIES, NECK_FAN],
        [cost(SILICONE_CONTAINERS, 1.4), MAGNESIUM_GUMMIES, NECK_FAN],
        [SILICONE_CONTAINERS, MAGNESIUM_GUMMIES, NECK_FAN],
      ]),
      notifier: { channel: "spy", notify: async (n) => { sent.push(...n); return { channel: "spy", delivered: true, detail: `${n.length} enviadas` }; } },
    });
    await ops.syncMarketplaces({ trigger: "test" }); // two MARGIN_BELOW_FLOOR marketplace alerts
    const w1 = await ops.portfolioWatch("test");
    expect(w1).toMatchObject({ status: "SUCCEEDED", portfolioRunId: "pf-1", previousRunId: null, products: 3, finalists: 2, alerts: [] });

    const w2 = await ops.portfolioWatch("schedule");
    expect(w2).toMatchObject({ previousRunId: "pf-1", finalists: 1, previousFinalists: 2, alertsCreated: 2 });
    expect(kinds(w2.alerts)).toEqual(["CUSHION_THIN:sbx-silicone-containers", "FINALIST_LOST:sbx-silicone-containers"]);
    expect(sent.map((n) => n.title)).toEqual(expect.arrayContaining([expect.stringMatching(/deja de ser finalista/)]));
    // a marketplace sync of the same products leaves the watch's state alert alone
    await ops.syncMarketplaces({ trigger: "test" });
    expect((await store.openAlerts()).some((x) => x.kind === "CUSHION_THIN")).toBe(true);

    // round 3: the silicone is back → new finalist, the thin-cushion state closes, the event alert waits for the CEO
    const w3 = await ops.portfolioWatch("schedule");
    expect(kinds(w3.alerts)).toEqual(["NEW_FINALIST:sbx-silicone-containers"]);
    expect(w3.alertsResolved).toBe(1);
    const open = (await store.openAlerts()).map((a) => a.kind).sort();
    expect(open).toEqual(["FINALIST_LOST", "MARGIN_BELOW_FLOOR", "MARGIN_BELOW_FLOOR", "NEW_FINALIST"]);
    expect(store.runs.filter((r) => r.kind === "PORTFOLIO_WATCH").map((r) => r.status)).toEqual(["SUCCEEDED", "SUCCEEDED", "SUCCEEDED"]);

    // an empty pipeline is not a failure
    expect((await ops.portfolioWatch("test")).portfolioRunId).toBeNull();
  });

  it("without the bulk-analysis port the job refuses to run", async () => {
    const { ops } = await sandboxOps();
    await expect(ops.portfolioWatch("test")).rejects.toThrow(/PortfolioWatchPort/);
  });
});
