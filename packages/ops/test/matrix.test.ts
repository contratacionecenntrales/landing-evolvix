import { describe, expect, it } from "vitest";
import { DEFAULT_POLICY, evaluateCandidate, SILICONE_CONTAINERS } from "@evolvix/gatekeeper";
import type { MarketObservation } from "@evolvix/marketplaces";
import { buildMarketMatrix } from "../src/index.js";
import { DAY2, sandboxOps } from "./helpers.js";

describe("Market Matrix (Amazon US/EU, Walmart, TikTok Shop)", () => {
  it("cruza el estudio de Amazon, los listings sincronizados y la evaluación, con la procedencia de cada cifra", async () => {
    const { ops, store, clock } = await sandboxOps();
    clock.now = DAY2;
    await ops.marketStudy({ trigger: "test" });
    const study = store.studies.find((s) => s.study.productId === "sbx-silicone-containers")!.study;
    const gk = evaluateCandidate(SILICONE_CONTAINERS, { evaluatedAt: DAY2 });
    const walmartObs: MarketObservation = {
      marketplace: "WALMART_US", externalId: "5512345", observedAt: DAY2.toISOString(), source: "WALMART_API", mode: "SANDBOX", currency: "USD",
      price: 23.97, offerCount: 4, reviews: 812,
    };
    const m = buildMarketMatrix({
      study, evaluation: { id: "ev", unitEconomics: gk.unitEconomics, fx: SILICONE_CONTAINERS.fx },
      listings: [
        { marketplace: "WALMART_US", externalId: "5512345", sellingPrice: 24.97, currency: "USD", observation: walmartObs, fee: { sourceLabel: "walmart-us-referral-2025.1", estimated: true, totalFees: 7.1 } },
      ],
      gatekeeper: DEFAULT_POLICY,
    });
    expect(m.rows.map((r) => r.marketplace)).toEqual(["AMAZON_US", "AMAZON_UK", "AMAZON_DE", "AMAZON_FR", "AMAZON_IT", "AMAZON_ES", "AMAZON_PT", "WALMART_US", "TIKTOK_US", "TIKTOK_UK"]);

    // Amazon: the study's classification and economics at the Buy Box (US lost the 30 % floor in the price war)
    const us = m.rows[0]!;
    expect(us).toMatchObject({ channel: "Amazon", presence: "LISTED", priceSource: "BUY_BOX", status: "MARGEN_INSUFICIENTE" });
    expect(us.economics!.basis).toBe("STUDY");
    expect(us.economics!.netMargin).toBe(study.rows[0]!.economics!.netMargin);

    // Walmart: observed price and fee quote of our listing; economics of the evaluation at our price
    const wm = m.rows.find((r) => r.marketplace === "WALMART_US")!;
    expect(wm).toMatchObject({ presence: "OWN_LISTING", price: 23.97, priceSource: "OBSERVED", offers: 4, reviews: 812, fees: { total: 7.1, source: "walmart-us-referral-2025.1", estimated: true } });
    expect(wm.economics).toMatchObject({ basis: "EVALUATION", netMargin: gk.unitEconomics.WALMART_US!.netMargin });
    expect(wm.status).toBe(gk.unitEconomics.WALMART_US!.netMargin >= 0.3 && gk.unitEconomics.WALMART_US!.roi >= 1 ? "VIABLE" : "MARGEN_INSUFICIENTE");

    // TikTok US: evaluated (our price) but no listing; TikTok UK: nothing measured → said so, not estimated
    const tk = m.rows.find((r) => r.marketplace === "TIKTOK_US")!;
    expect(tk).toMatchObject({ presence: "UNKNOWN", priceSource: "OUR_PRICE", price: 24.99 });
    expect(m.rows.find((r) => r.marketplace === "TIKTOK_UK")).toMatchObject({ status: "NO_EVALUADO", economics: null, price: null, notes: ["Sin listing ni evaluación en este canal."] });

    expect(m.summary.measured).toBe(9);
    expect(m.summary.byChannel.find((c) => c.channel === "Amazon")).toEqual({ channel: "Amazon", viable: 6, total: 7 });
    expect(m.summary.best!.netMargin).toBe(Math.max(...m.rows.filter((r) => r.status === "VIABLE").map((r) => r.economics!.netMargin)));
  });

  it("sin estudio ni listings: las columnas Amazon sin evaluación piden vincular el ASIN", () => {
    const m = buildMarketMatrix({ study: null, evaluation: null, listings: [], gatekeeper: DEFAULT_POLICY });
    expect(m.summary).toMatchObject({ viable: 0, measured: 0, best: null });
    expect(m.rows[0]).toMatchObject({ status: "NO_EVALUADO", notes: ["Sin estudio de mercado: vincula un ASIN y lanza el estudio."] });
  });
});
