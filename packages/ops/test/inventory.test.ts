import { describe, expect, it } from "vitest";
import { SILICONE_CONTAINERS } from "@evolvix/gatekeeper";
import type { LaunchInventory } from "@evolvix/marketplaces";
import { INVENTORY_POLICY, inventoryAlerts, leadTimeDays, planInventory, type InventoryInput } from "../src/index.js";

const NOW = new Date("2026-12-09T08:00:00.000Z");
const stock = (fulfillable: number, inbound = 0): LaunchInventory => ({ status: "READ", source: "SP_API_FBA_INVENTORY", fulfillable, inbound, reserved: 0, unfulfillable: 0, skus: 1, truncated: false, detail: null });
const flat = { ...SILICONE_CONTAINERS, signals: { ...SILICONE_CONTAINERS.signals, monthlySales12m: [] } }; // CV 0 → safety floor of 7 days
const base = (o: Partial<InventoryInput>): InventoryInput => ({
  inventory: stock(600), recent: { units: 900, days: 90 }, period: { units: 1000, days: 100 }, candidate: flat, landedCostPerUnit: 8, currency: "USD", now: NOW, ...o,
});

describe("mejora 6 · inventario y caja tras el lanzamiento", () => {
  const lt = leadTimeDays(SILICONE_CONTAINERS)!;
  it("lead time as metric 12: manufacturing + transit + 7 days of receiving", () => {
    expect(lt).toBe(SILICONE_CONTAINERS.sourcing.manufacturingDays + SILICONE_CONTAINERS.sourcing.freight!.transitDays + 7);
  });

  it("covers less than the lead time → STOCKOUT_RISK with the gap and a suggested order (MOQ floor, landed cash, 30 % deposit)", () => {
    // 10 units/day (recent window), 300 available → 30 days of cover
    const p = planInventory(base({ inventory: stock(200, 100) }));
    expect(p).toMatchObject({ status: "STOCKOUT_RISK", dailyUnits: 10, coverageDays: 30, leadTimeDays: lt, gapDays: lt - 30, stockoutOn: "2027-01-08", orderBy: "2026-12-09" });
    expect(p.velocity).toEqual({ units: 900, days: 90, source: "ADS_WINDOW", early: false });
    expect(p.safetyStock).toBe(70); // floor: 7 days × 10
    expect(p.reorderPoint).toBe(10 * lt + 70);
    // need = 10 × (lt + 90) + 70 − 300
    const need = 10 * (lt + 90) + 70 - 300;
    const units = Math.max(need, SILICONE_CONTAINERS.sourcing.moq);
    expect(p.suggestedOrder).toEqual({ units, landedCost: 8, cashTotal: units * 8, depositAtOrder: units * SILICONE_CONTAINERS.sourcing.unitCost * 0.3, currency: "USD", estimated: true });
    const [a] = inventoryAlerts(p, { trackingId: "t1", productId: "p1", productName: "Contenedores", listingId: null, marketplace: "AMAZON_US" });
    expect(a).toMatchObject({ kind: "STOCKOUT_RISK", severity: "CRITICAL", stateful: true, key: "INVENTORY:STOCKOUT_RISK:t1" });
    expect(a!.body).toMatch(/El pago es tuyo/);
  });

  it("between the lead time and the reorder point → REORDER_NOW; within the review window → REORDER_SOON; plenty → OK; too much → OVERSTOCK", () => {
    expect(planInventory(base({ inventory: stock(10 * lt + 30) })).status).toBe("REORDER_NOW");
    const soon = planInventory(base({ inventory: stock(10 * lt + 70 + 100) }));
    expect(soon).toMatchObject({ status: "REORDER_SOON", orderBy: "2026-12-19" });
    expect(soon.suggestedOrder).not.toBeNull();
    const ok = planInventory(base({ inventory: stock(10 * lt + 70 + 400) }));
    expect(ok.status).toBe("OK");
    expect(ok.suggestedOrder).toBeNull();
    expect(inventoryAlerts(ok, { trackingId: "t1", productId: "p1", productName: "x", listingId: null, marketplace: "AMAZON_US" })).toEqual([]);
    expect(planInventory(base({ inventory: stock(10 * (INVENTORY_POLICY.overstockDays + 1)) })).status).toBe("OVERSTOCK");
  });

  it("the variability of the 12-month series raises the safety stock above the floor (z · CV · d · √LT)", () => {
    const seasonal = { ...flat, signals: { ...flat.signals, monthlySales12m: [100, 120, 150, 300, 600, 900, 1000, 700, 300, 150, 100, 80] } };
    const p = planInventory(base({ candidate: seasonal }));
    expect(p.safetyStock!).toBeGreaterThan(70);
  });

  it("falls back to the launch period, flags early velocity and explains what is missing", () => {
    const early = planInventory(base({ recent: null, period: { units: 50, days: 10 } }));
    expect(early.velocity).toMatchObject({ source: "LAUNCH_PERIOD", early: true });
    expect(early.detail).toMatch(/orientativo/);
    expect(planInventory(base({ inventory: { ...stock(0), status: "UNSUPPORTED", fulfillable: null, detail: "TikTok Shop: …" } }))).toMatchObject({ status: "NO_STOCK_DATA", detail: "TikTok Shop: …" });
    expect(planInventory(base({ recent: null, period: { units: 0, days: 30 } })).status).toBe("NO_SALES");
    const noTransit = { ...flat, sourcing: { ...flat.sourcing, freight: undefined } } as unknown as typeof flat;
    expect(planInventory(base({ candidate: noTransit })).status).toBe("NO_LEAD_TIME");
  });
});
