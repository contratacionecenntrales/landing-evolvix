/**
 * Mejora 6 · Inventory and cash after the launch (pure).
 *
 * With the real sales velocity of a followed launch and the stock the marketplace holds (FBA Inventory API), the
 * planner says how many days the stock covers, when to reorder (the same reorder point as metric 12:
 * ROP = d·LT + z·σd·√LT, σd ≈ CV(12 m)·d, with a floor of days of safety), whether the next shipment would arrive
 * after a stockout, and how much an order would be and cost (landed cost of the evaluation, supplier deposit at
 * order). It proposes; paying the supplier stays human. Thresholds are versioned policy; no randomness, no clock.
 */
import { stats, DEFAULT_POLICY, type CandidateInput, type GatekeeperPolicy, type MarketplaceId } from "@evolvix/gatekeeper";
import type { LaunchInventory } from "@evolvix/marketplaces";
import type { DetectedAlert } from "./alerts.js";

export const INVENTORY_POLICY = {
  version: "evolvix-inventory-2026.12",
  /** Safety stock never below this many days of sales (CV 0 would give none). */
  minSafetyDays: 7,
  /** REORDER_SOON when the stock reaches the reorder point within this many days. */
  reviewDays: 14,
  /** An order covers the lead time plus this many days of sales after it arrives. */
  coverDaysAfterArrival: 90,
  /** More than this many days of cover → OVERSTOCK (storage fees, long-term storage). */
  overstockDays: 180,
  /** Velocity from fewer days than this is shown but flagged as early. */
  minVelocityDays: 14,
  /** Supplier deposit at purchase order (rest before shipping), the same 30/70 T/T as the CFO agent. */
  depositShare: 0.3,
} as const;
export type InventoryPolicy = { [K in keyof typeof INVENTORY_POLICY]: (typeof INVENTORY_POLICY)[K] extends string ? string : number };

export type InventoryStatus = "OK" | "REORDER_SOON" | "REORDER_NOW" | "STOCKOUT_RISK" | "OVERSTOCK" | "NO_STOCK_DATA" | "NO_SALES" | "NO_LEAD_TIME";

export interface InventoryPlan {
  status: InventoryStatus;
  detail: string;
  dailyUnits: number | null;
  velocity: { units: number; days: number; source: "ADS_WINDOW" | "LAUNCH_PERIOD"; early: boolean } | null;
  stock: { fulfillable: number; inbound: number; reserved: number; available: number; source: string } | null;
  leadTimeDays: number | null;
  safetyStock: number | null;
  reorderPoint: number | null;
  coverageDays: number | null;
  /** Day the available stock runs out at the current velocity. */
  stockoutOn: string | null;
  /** Last day to place the order so it arrives before the safety stock is used (today if already late). */
  orderBy: string | null;
  /** Days without stock if the order were placed today (lead time − cover), 0 if none. */
  gapDays: number;
  suggestedOrder: { units: number; landedCost: number | null; depositAtOrder: number; cashTotal: number | null; currency: string; estimated: true } | null;
  policyVersion: string;
}

export interface InventoryInput {
  inventory: LaunchInventory | null;
  /** Units sold and days: the Amazon Ads window (recent, ≤ 90 days) when there is one, else the whole launch period. */
  recent: { units: number; days: number } | null;
  period: { units: number; days: number } | null;
  candidate: CandidateInput | null;
  landedCostPerUnit: number | null;
  currency: string;
  now: Date;
}

const DAY = 86_400_000;
const day = (d: Date) => d.toISOString().slice(0, 10);

/** Replenishment lead time as metric 12 computes it (manufacturing + transit + FC receiving); null without transit. */
export function leadTimeDays(candidate: CandidateInput, gk: GatekeeperPolicy = DEFAULT_POLICY): number | null {
  const src = candidate.sourcing;
  const transit = src.incoterm === "DDP" ? src.ddpTransitDays : src.freight?.transitDays;
  return transit === undefined ? null : src.manufacturingDays + transit + gk.leadTime.receivingDays;
}

export function planInventory(input: InventoryInput, gk: GatekeeperPolicy = DEFAULT_POLICY, policy: InventoryPolicy = INVENTORY_POLICY): InventoryPlan {
  const out: InventoryPlan = {
    status: "NO_STOCK_DATA", detail: "", dailyUnits: null, velocity: null, stock: null, leadTimeDays: null, safetyStock: null, reorderPoint: null,
    coverageDays: null, stockoutOn: null, orderBy: null, gapDays: 0, suggestedOrder: null, policyVersion: policy.version,
  };
  const inv = input.inventory;
  if (!inv || inv.status !== "READ" || inv.fulfillable === null) {
    out.detail = inv?.detail ?? "Sin lectura de stock del marketplace.";
    return out;
  }
  const inbound = inv.inbound ?? 0;
  out.stock = { fulfillable: inv.fulfillable, inbound, reserved: inv.reserved ?? 0, available: inv.fulfillable + inbound, source: `FBA Inventory API${inv.truncated ? " (inventario truncado)" : ""}` };

  const v = input.recent && input.recent.days > 0 ? { ...input.recent, source: "ADS_WINDOW" as const } : input.period && input.period.days > 0 ? { ...input.period, source: "LAUNCH_PERIOD" as const } : null;
  if (!v || v.units <= 0) {
    out.status = "NO_SALES";
    out.detail = `Stock disponible ${out.stock.available} uds y sin ventas en el periodo: no hay ritmo con el que planificar.`;
    return out;
  }
  const d = v.units / v.days;
  out.velocity = { units: v.units, days: v.days, source: v.source, early: v.days < policy.minVelocityDays };
  out.dailyUnits = d;
  const available = out.stock.available;
  out.coverageDays = available / d;
  out.stockoutOn = day(new Date(input.now.getTime() + Math.floor(out.coverageDays) * DAY));

  const lt = input.candidate ? leadTimeDays(input.candidate, gk) : null;
  if (lt === null) {
    out.status = "NO_LEAD_TIME";
    out.detail = `Cobertura ${Math.floor(out.coverageDays)} días, pero la evaluación no tiene tiempo de tránsito: no se puede calcular el punto de pedido.`;
    return out;
  }
  out.leadTimeDays = lt;
  const series = input.candidate!.signals.monthlySales12m;
  const cv = series.length === 12 && series.some((x) => x > 0) ? stats.coefficientOfVariation(series) : 0;
  const safety = Math.max(gk.leadTime.serviceLevelZ * cv * d * Math.sqrt(lt), d * policy.minSafetyDays);
  out.safetyStock = Math.ceil(safety);
  const rop = d * lt + safety;
  out.reorderPoint = Math.ceil(rop);
  const daysToRop = (available - rop) / d;
  out.orderBy = day(new Date(input.now.getTime() + Math.max(0, Math.floor(daysToRop)) * DAY));
  out.gapDays = Math.max(0, Math.ceil(lt - out.coverageDays));

  const cover = Math.floor(out.coverageDays);
  if (out.coverageDays < lt) {
    out.status = "STOCKOUT_RISK";
    out.detail = `El stock cubre ${cover} días y reponer tarda ${lt}: aunque pidas hoy, ~${out.gapDays} días sin stock (se agota hacia el ${out.stockoutOn}).`;
  } else if (available <= rop) {
    out.status = "REORDER_NOW";
    out.detail = `Por debajo del punto de pedido (${out.reorderPoint} uds): pide ya para no gastar el stock de seguridad (cobertura ${cover} días, reposición ${lt}).`;
  } else if (daysToRop <= policy.reviewDays) {
    out.status = "REORDER_SOON";
    out.detail = `Llegará al punto de pedido (${out.reorderPoint} uds) hacia el ${out.orderBy}: prepara el pedido.`;
  } else if (out.coverageDays > policy.overstockDays) {
    out.status = "OVERSTOCK";
    out.detail = `Cobertura de ${cover} días (> ${policy.overstockDays}): exceso de stock, vigila el almacenaje de larga duración.`;
  } else {
    out.status = "OK";
    out.detail = `Cobertura de ${cover} días; punto de pedido ${out.reorderPoint} uds, pedir hacia el ${out.orderBy}.`;
  }
  if (out.velocity.early) out.detail += ` Ritmo de solo ${v.days} días: orientativo.`;

  if (out.status === "STOCKOUT_RISK" || out.status === "REORDER_NOW" || out.status === "REORDER_SOON") {
    const need = Math.ceil(d * (lt + policy.coverDaysAfterArrival) + safety - available);
    const units = Math.max(need, input.candidate!.sourcing.moq);
    const landed = input.landedCostPerUnit;
    out.suggestedOrder = {
      units, currency: input.currency, estimated: true,
      landedCost: landed, cashTotal: landed === null ? null : units * landed,
      depositAtOrder: units * input.candidate!.sourcing.unitCost * policy.depositShare,
    };
  }
  return out;
}

/** State alerts of the sales job: they close by themselves when the stock is back above the reorder point. */
export const INVENTORY_ALERT_KINDS = ["STOCKOUT_RISK", "REORDER_NOW"] as const;

export function inventoryAlerts(plan: InventoryPlan, t: { trackingId: string; productId: string; productName: string; listingId: string | null; marketplace: MarketplaceId }): DetectedAlert[] {
  if (plan.status !== "STOCKOUT_RISK" && plan.status !== "REORDER_NOW") return [];
  const o = plan.suggestedOrder;
  const order = o ? ` Pedido sugerido: ${o.units} uds${o.cashTotal !== null ? ` (~${o.cashTotal.toFixed(0)} ${o.currency} aterrizado, depósito ${o.depositAtOrder.toFixed(0)} ${o.currency})` : ""}. El pago es tuyo.` : "";
  return [{
    kind: plan.status, severity: plan.status === "STOCKOUT_RISK" ? "CRITICAL" : "WARNING", stateful: true, key: `INVENTORY:${plan.status}:${t.trackingId}`,
    productId: t.productId, listingId: t.listingId, marketplace: t.marketplace,
    title: plan.status === "STOCKOUT_RISK" ? `Riesgo de rotura de stock: ${t.productName} (${t.marketplace})` : `Toca reponer ${t.productName} (${t.marketplace})`,
    body: plan.detail + order,
    data: { trackingId: t.trackingId, coverageDays: plan.coverageDays, leadTimeDays: plan.leadTimeDays, reorderPoint: plan.reorderPoint, suggestedOrder: o },
  }];
}
