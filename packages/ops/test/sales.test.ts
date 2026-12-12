import { describe, expect, it } from "vitest";
import { computeUnitEconomics, MARKETPLACE_PROFILES, NECK_FAN, SILICONE_CONTAINERS, type CandidateInput } from "@evolvix/gatekeeper";
import { createMarketplaceGateway, type LaunchSales } from "@evolvix/marketplaces";
import { buildLaunchReading, completeLaunchOutcome, type LaunchReading, type LaunchSalesPort, type LaunchTarget, type Notification, type Notifier } from "../src/index.js";
import { sandboxOps } from "./helpers.js";

const AT = new Date("2026-12-07T08:00:00Z");
const target = (over: Partial<LaunchTarget> = {}, input: CandidateInput = SILICONE_CONTAINERS): LaunchTarget => ({
  trackingId: "trk-1", productId: input.id, productName: input.product.name, marketplace: "AMAZON_US", externalId: "B0C7K2M4QX",
  launchedAt: "2026-09-01T00:00:00.000Z", listingId: "lst_00", evaluation: { evaluationId: "ev-1", input, policyVersion: "evolvix-2026.12" }, ...over,
});
const sales = (t: LaunchTarget) => createMarketplaceGateway({}, { clock: () => AT }).gateway.launchSales({ marketplace: t.marketplace, externalId: t.externalId, from: new Date(t.launchedAt), to: AT });

describe("F11 · launch reading (pure)", () => {
  it("Amazon: real price and real fees in the Gatekeeper's unit economics; landed cost stays the forecast", async () => {
    const t = target();
    const r = buildLaunchReading(t, await sales(t), AT);
    expect(r.status).toBe("READY");
    // 2026-09-01 → 2026-12-07 08:00 = 97 whole days ≥ 60 → mature
    expect(r).toMatchObject({ observedDays: 97, mature: true, maturesOn: "2026-10-31", units: 1164, avgSellingPrice: 22.49, source: "SP_API_SALES" });
    // cross-check: the same computation by hand on the candidate with price 22.49 and the SP-API fees at that price
    const m = SILICONE_CONTAINERS.markets.find((x) => x.marketplace === "AMAZON_US")!;
    const ue = computeUnitEconomics(SILICONE_CONTAINERS.product, SILICONE_CONTAINERS.sourcing,
      { ...m, sellingPrice: 22.49, referralRate: 3.37 / 22.49, fulfillmentFee: r.economics!.fulfillmentFee }, SILICONE_CONTAINERS.fx);
    expect(r.economics!.netMargin).toBeCloseTo(ue.netMargin, 10);
    expect(r.draft).toEqual({ marketplace: "AMAZON_US", launchedAt: "2026-09-01T00:00:00.000Z", observedDays: 97, unitsSold: 1164, avgSellingPrice: 22.49, netMargin: r.economics!.netMargin, roi: r.economics!.roi, acos: r.advertising!.acos });
    expect(r.economics!.roi).toBeCloseTo(ue.roi, 10);
    // the forecast landed cost is never passed off as a real one
    expect(r.draft).not.toHaveProperty("landedCostPerUnit");
    expect(r.provenance.find((p) => p.field.startsWith("Coste aterrizado"))!.estimated).toBe(true);
    expect(r.provenance.find((p) => p.field === "Comisión y logística")!.estimated).toBe(false);
  });

  it("TikTok: settled affiliate commissions replace the assumed ones", async () => {
    const t = target({ marketplace: "TIKTOK_US", externalId: "1729587463920817215", launchedAt: "2026-09-15T00:00:00.000Z" });
    const r = buildLaunchReading(t, await sales(t), AT);
    expect(r.status).toBe("READY");
    expect(r.units).toBe(22);
    // affiliate cost per order in the model = settled commissions per unit: 41.23 / 22
    expect(r.economics!.affiliateCost).toBeCloseTo(41.23 / 22, 8);
    expect(r.notes.join(" ")).toMatch(/liquidados/);
  });

  it("never invents: no evaluation, a market it did not cover, no sales or a failed read stay blocked with the reason", async () => {
    const t = target();
    const s = await sales(t);
    expect(buildLaunchReading({ ...t, evaluation: null }, s, AT)).toMatchObject({ status: "INCOMPLETE", draft: null });
    const other = buildLaunchReading(target({}, NECK_FAN), { ...s, marketplace: "AMAZON_US" }, AT);
    expect(other.status).toBe("READY");
    const noMarket = buildLaunchReading(target({ marketplace: "AMAZON_FR" }), s, AT);
    expect(noMarket.problems[0]).toMatch(/no incluye AMAZON_FR/);
    expect(buildLaunchReading(t, { ...s, units: 0, grossRevenue: 0 }, AT).problems[0]).toMatch(/Sin ventas/);
    const failed: LaunchSales = { ...s, units: null, grossRevenue: null, errors: [{ step: "sales", message: "403 Unauthorized" }] };
    expect(buildLaunchReading(t, failed, AT)).toMatchObject({ status: "FAILED", draft: null });
  });

  it("a young launch is READY but not mature yet, and the CEO's TACoS completes the result", async () => {
    const t = target({ launchedAt: "2026-11-01T00:00:00.000Z" });
    const r = buildLaunchReading(t, await sales(t), AT);
    expect(r).toMatchObject({ status: "READY", observedDays: 36, mature: false, maturesOn: "2026-12-31" });
    const o = completeLaunchOutcome(r.draft!, { tacos: 0.12, rating: 4.4, acos: undefined });
    expect(o).toMatchObject({ tacos: 0.12, rating: 4.4, unitsSold: 1164 });
    // an empty field keeps what Amazon Ads read (F11·E2); a typed one replaces it
    expect(o.acos).toBe(r.draft!.acos);
    expect(completeLaunchOutcome(r.draft!, { tacos: 0.12, acos: 0.3 }).acos).toBe(0.3);
    expect(() => completeLaunchOutcome(r.draft!, { tacos: -1 })).toThrow();
  });
});

describe("F11·E2 · advertising in the launch reading", () => {
  it("Amazon Ads: ACOS in the draft and a suggested TACoS on revenue without VAT of the same days, with provenance", async () => {
    const t = target();
    const s = await sales(t);
    const r = buildLaunchReading(t, s, AT);
    const a = s.advertising!;
    expect(r.advertising).toMatchObject({ status: "READ", from: "2026-09-08", to: "2026-12-06", days: 90, coversLaunch: false });
    // US: no VAT in the price → TACoS = spend / window sales; ACOS = spend / attributed sales
    expect(r.advertising!.tacos).toBeCloseTo(a.spend! / a.windowGrossRevenue!, 12);
    expect(r.advertising!.acos).toBeCloseTo(a.spend! / a.attributedSales!, 12);
    expect(r.suggestedTacos).toBe(r.advertising!.tacos);
    expect(r.draft!.acos).toBe(r.advertising!.acos);
    // the draft never carries the TACoS: the CEO confirms it
    expect(r.draft).not.toHaveProperty("tacos");
    expect(r.provenance.find((p) => p.field === "TACoS")).toMatchObject({ estimated: false });
    expect(r.notes.join(" ")).toMatch(/Sponsored Brands/);
    expect(r.notes.join(" ")).toMatch(/últimos 90 días/);
  });

  it("EU: the TACoS base is the revenue without VAT (same base as the margin)", async () => {
    const t = target();
    const s = await sales(t);
    const de = SILICONE_CONTAINERS.markets.find((m) => m.marketplace === "AMAZON_DE");
    expect(de).toBeDefined();
    const vat = de!.vatRate ?? MARKETPLACE_PROFILES.AMAZON_DE.vatRate;
    expect(vat).toBeGreaterThan(0);
    const r = buildLaunchReading(target({ marketplace: "AMAZON_DE" }), { ...s, marketplace: "AMAZON_DE", fees: null }, AT);
    expect(r.advertising!.tacos).toBeCloseTo(s.advertising!.spend! / (s.advertising!.windowGrossRevenue! / (1 + vat)), 12);
  });

  it("without Ads (not connected, pending, spend without sales) the TACoS stays the CEO's to type, with the reason", async () => {
    const t = target();
    const s = await sales(t);
    const unconfigured = buildLaunchReading(t, { ...s, advertising: { ...s.advertising!, status: "UNCONFIGURED", mode: "UNCONFIGURED", spend: null, attributedSales: null, windowGrossRevenue: null } }, AT);
    expect(unconfigured).toMatchObject({ status: "READY", suggestedTacos: null });
    expect(unconfigured.draft).not.toHaveProperty("acos");
    expect(unconfigured.notes.join(" ")).toMatch(/Amazon Ads sin conectar/);
    const pending = buildLaunchReading(t, { ...s, advertising: { ...s.advertising!, status: "PENDING", spend: null, detail: "informe en preparación" } }, AT);
    expect(pending.suggestedTacos).toBeNull();
    expect(pending.notes.join(" ")).toMatch(/PENDING.*informe en preparación/);
    const noSales = buildLaunchReading(t, { ...s, advertising: { ...s.advertising!, windowGrossRevenue: 0, windowUnits: 0 } }, AT);
    expect(noSales.suggestedTacos).toBeNull();
    expect(noSales.notes.join(" ")).toMatch(/gasto publicitario sin ventas/);
    // mejora 7 · TikTok: TikTok Ads spend of the campaigns named with the product id over settled revenue (US: no VAT)
    const tt = target({ marketplace: "TIKTOK_US", externalId: "1729587463920817215", launchedAt: "2026-09-15T00:00:00.000Z" });
    const ttSales = await sales(tt);
    const ttr = buildLaunchReading(tt, ttSales, AT);
    expect(ttr.advertising).toMatchObject({ status: "READ", coversLaunch: true });
    expect(ttr.suggestedTacos).toBeCloseTo(ttSales.advertising!.spend! / ttSales.grossRevenue!, 10);
    expect(ttr.suggestedTacos!).toBeGreaterThan(0.1);
    expect(ttr.suggestedTacos!).toBeLessThan(0.2);
    expect(ttr.provenance.map((p) => p.source).join(" ")).toMatch(/TikTok Ads/);
    // without the TikTok Ads connector the TACoS stays manual, with the reason
    const noTt = buildLaunchReading(tt, { ...ttSales, advertising: { ...ttSales.advertising!, status: "UNCONFIGURED", spend: null, source: null } }, AT);
    expect(noTt.suggestedTacos).toBeNull();
    expect(noTt.notes.join(" ")).toMatch(/TikTok Ads sin conectar/);
  });
});

describe("F11 · weekly sales job", () => {
  it("reads every followed launch, raises its own alert on a failed read and pushes a new calibration proposal", async () => {
    const sent: Notification[] = [];
    const notifier: Notifier = { channel: "test", notify: async (items) => { sent.push(...items); return { channel: "test", delivered: true, detail: `${items.length}` }; } };
    const { ops, store, clock } = await sandboxOps({ notifier });
    clock.now = AT;
    const saved: LaunchReading[] = [];
    let calls = 0;
    const port: LaunchSalesPort = {
      targets: async () => [target(), target({ trackingId: "trk-2", productId: NECK_FAN.id, productName: NECK_FAN.product.name, externalId: "B0MISSING", listingId: "lst_05" }, NECK_FAN)],
      saveReading: async (_run, r) => { saved.push(r); return { id: `rd-${saved.length}` }; },
      calibrateIfChanged: async () => (calls++ === 0 ? { runId: "cal-1", status: "PROPOSED", proposed: { version: "evolvix-2026.12-cal.abcd1234", changes: 5 } } : null),
    };
    (ops as unknown as { deps: { launches: LaunchSalesPort } }).deps.launches = port;
    const s = await ops.launchSales("test");
    expect(s).toMatchObject({ status: "PARTIAL", launches: 2, ready: 1, failed: 1, alertsCreated: 2, inventory: { REORDER_NOW: 1 } });
    expect(saved.map((r) => r.status)).toEqual(["READY", "FAILED"]);
    const alert = (await store.openAlerts()).find((a) => a.kind === "SALES_READ_FAILED")!;
    expect(alert.key).toBe("SALES_READ_FAILED:trk-2");
    // mejora 6 · the containers sell ~12.3/day (Amazon Ads window) with 720 available and 57 days of lead time → reorder now
    expect(saved[0]!.inventory).toMatchObject({ status: "REORDER_NOW", reorderPoint: 788, leadTimeDays: 57, stock: { available: 720 } });
    expect((await store.openAlerts()).find((a) => a.kind === "REORDER_NOW")!.key).toBe("INVENTORY:REORDER_NOW:trk-1");
    expect(sent.map((n) => n.path)).toEqual(["/alertas", "/alertas", "/aprendizaje"]);

    // next week the read works (fixed target) → the alert closes by itself; nothing changed → no new calibration
    port.targets = async () => [target()];
    const s2 = await ops.launchSales("test");
    expect(s2).toMatchObject({ status: "SUCCEEDED", alertsResolved: 0, calibration: null });
    port.targets = async () => [target(), target({ trackingId: "trk-2", productId: NECK_FAN.id, productName: NECK_FAN.product.name, externalId: "B0CN7T5VXD", listingId: "lst_05", launchedAt: "2026-10-06T00:00:00.000Z" }, NECK_FAN)];
    const s3 = await ops.launchSales("test");
    expect(s3).toMatchObject({ status: "SUCCEEDED", ready: 2, alertsResolved: 1 });
    expect((await store.openAlerts()).some((a) => a.kind === "SALES_READ_FAILED")).toBe(false);
  });

  it("a marketplace sync never closes the sales job's alerts", async () => {
    const { ops, store, clock } = await sandboxOps();
    clock.now = AT;
    await store.upsertAlert({ kind: "SALES_READ_FAILED", severity: "WARNING", stateful: true, key: "SALES_READ_FAILED:x", productId: SILICONE_CONTAINERS.id, listingId: "lst_00", marketplace: "AMAZON_US", title: "t", body: "b", data: {} }, AT);
    await ops.syncMarketplaces({ trigger: "test" });
    expect((await store.openAlerts()).some((a) => a.key === "SALES_READ_FAILED:x")).toBe(true);
  });
});
