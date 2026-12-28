import { describe, expect, it } from "vitest";
import { InlineQueue, WebhookNotifier, createNotifier, type Notification } from "../src/index.js";
import { DAY2, sandboxOps } from "./helpers.js";

describe("OpsService — marketplace sync (SANDBOX, two recorded days)", () => {
  it("day 1: snapshots, real fees, re-evaluation of every product and state alerts", async () => {
    const { ops, store } = await sandboxOps();
    const s = await ops.syncMarketplaces({ trigger: "test" });
    expect(s).toMatchObject({ status: "SUCCEEDED", listings: 9, observations: 9, feeQuotes: 9, errors: [], modes: ["SANDBOX"] });
    expect(s.reevaluated.map((r) => r.productId).sort()).toEqual(["sbx-magnesium-gummies", "sbx-neck-fan", "sbx-office-chair", "sbx-silicone-containers"]);
    // The new evaluation of the silicone containers uses SP-API fees and keeps the audit trail
    const sil = await store.latestEvaluation("sbx-silicone-containers");
    expect(sil!.result.unitEconomics.AMAZON_US!.feeSources.fulfillment).toMatch(/^SP-API getMyFeesEstimate B0C7K2M4QX/);
    expect(sil!.result.unitEconomics.TIKTOK_US!.feeSources.referral).toMatch(/^TikTok Shop liquidaciones/);
    expect(sil!.result.unitEconomics.WALMART_US!.fulfillmentFee).toBe(4.45); // typed by a person: the rate card does not overwrite it
    expect(store.alerts.map((a) => a.kind).sort()).toEqual(["MARGIN_BELOW_FLOOR", "MARGIN_BELOW_FLOOR"]);
  });

  it("day 2: competitor undercut, Amazon Retail, fee increase; re-running dedupes and stays idempotent", async () => {
    const { ops, store, clock } = await sandboxOps();
    await ops.syncMarketplaces({ trigger: "test" });
    clock.now = DAY2;
    const s2 = await ops.syncMarketplaces({ trigger: "test" });
    expect(s2.reevaluated.map((r) => r.productId)).toEqual(["sbx-silicone-containers"]); // only the UK FBA fee moved
    const open = (await store.openAlerts()).map((a) => a.kind).sort();
    expect(open).toEqual([
      "AMAZON_RETAIL_ENTERED", "BSR_WORSENED", "FEE_INCREASE", "MARGIN_BELOW_FLOOR", "MARGIN_BELOW_FLOOR",
      "OFFER_SURGE", "PRICE_DROP", "UNDERCUT",
    ]);
    expect(s2.alertsCreated).toBe(6);
    // UK FBA 3.08 → 3.41 GBP
    expect(store.alerts.find((a) => a.kind === "FEE_INCREASE")!.title).toContain("(AMAZON_UK): +0,33 GBP");

    const s3 = await ops.syncMarketplaces({ trigger: "test" });
    expect(s3).toMatchObject({ alertsCreated: 0, alertsResolved: 0, reevaluated: [] });
    // same input → no new evaluation; observations accumulate as a time series
    expect(store.evaluations.filter((e) => e.productId === "sbx-silicone-containers")).toHaveLength(3);
    expect(store.observations).toHaveLength(27);
  });

  it("notifies only new CRITICAL/WARNING alerts, most severe first", async () => {
    const sent: Notification[][] = [];
    const { ops, clock } = await sandboxOps({ notifier: { channel: "spy", notify: async (n) => { sent.push(n); return { channel: "spy", delivered: true, detail: "ok" }; } } });
    await ops.syncMarketplaces({ trigger: "test" });
    clock.now = DAY2;
    await ops.syncMarketplaces({ trigger: "test" });
    const day2 = sent[1]!;
    expect(day2.map((n) => n.severity)).toEqual(["CRITICAL", "WARNING", "WARNING", "WARNING"]);
    expect(day2.some((n) => n.title.includes("BSR"))).toBe(false);
  });
});

describe("daily briefing job", () => {
  it("stores the briefing with the open market alerts and reports delivery", async () => {
    const { ops, store, clock } = await sandboxOps();
    await ops.syncMarketplaces({ trigger: "test" });
    clock.now = DAY2;
    await ops.syncMarketplaces({ trigger: "test" });
    const b = await ops.dailyBriefing("schedule");
    expect(b.openAlerts).toBe(8);
    const rec = store.briefings[0]!;
    expect(rec.alerts[0]!.severity).toBe("CRITICAL");
    expect(rec.briefing.opportunities.length).toBeGreaterThan(0);
    expect(rec.delivery).toMatchObject({ channel: "in-app", delivered: false });
    expect(store.runs.at(-1)).toMatchObject({ kind: "DAILY_BRIEFING", status: "SUCCEEDED" });
  });
});

describe("queues and notifiers", () => {
  it("InlineQueue runs the job in-process and returns its result", async () => {
    const { ops } = await sandboxOps();
    const r = await new InlineQueue(ops).enqueue("marketplace-sync", { trigger: "manual", productIds: ["sbx-neck-fan"] });
    expect(r.mode).toBe("inline");
    expect(r.mode === "inline" && r.result.listings).toBe(1);
  });
  it("webhook only in LIVE with a URL; Slack-compatible payload", async () => {
    expect(createNotifier({}).channel).toBe("in-app");
    expect(createNotifier({ EVOLVIX_MODE: "LIVE" }).channel).toBe("in-app");
    const bodies: string[] = [];
    const n = new WebhookNotifier("https://hooks.example/x", async (r) => { bodies.push(r.body!); return { status: 200, headers: {}, body: "ok" }; }, "https://evolvix.example");
    const res = await n.notify([{ severity: "CRITICAL", title: "Amazon Retail vende", body: "detalle", path: "/alertas" }]);
    expect(res).toEqual({ channel: "webhook", delivered: true, detail: "HTTP 200" });
    expect(JSON.parse(bodies[0]!)).toEqual({ text: "🔴 *Amazon Retail vende*\ndetalle\nhttps://evolvix.example/alertas" });
  });
});
