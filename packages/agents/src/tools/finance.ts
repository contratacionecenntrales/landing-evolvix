import {
  computeUnitEconomics, convert, MARKETPLACES, type CandidateInput, type MarketEconomicsInput,
  type SourcingInput, type UnitEconomics,
} from "@evolvix/gatekeeper";
import { z } from "zod";
import { r2, r4 } from "../text.js";
import { defineTool, marketOf, profileOf, requireCandidate, ToolError, type ToolEnv } from "./types.js";

const marketplaceSchema = z.enum(MARKETPLACES);

/** Unit economics with optional scenario overrides; every other input comes from the candidate. */
export function scenarioEconomics(
  c: CandidateInput,
  o: { marketplace?: (typeof MARKETPLACES)[number]; sellingPrice?: number; unitCost?: number; market?: Partial<MarketEconomicsInput>; sourcing?: Partial<SourcingInput>; fxMultiplier?: number },
): UnitEconomics {
  const market = { ...marketOf(c, o.marketplace), ...o.market, ...(o.sellingPrice !== undefined ? { sellingPrice: o.sellingPrice } : {}) };
  const sourcing = { ...c.sourcing, ...o.sourcing, ...(o.unitCost !== undefined ? { unitCost: o.unitCost } : {}) };
  const k = o.fxMultiplier ?? 1;
  // fx = units of each currency per 1 USD; a USD appreciation of x% multiplies every non-USD rate by (1+x).
  const fx = { ...c.fx, EUR: c.fx.EUR * k, GBP: c.fx.GBP * k, CNY: c.fx.CNY * k };
  return computeUnitEconomics(c.product, sourcing, market, fx);
}

export function summarizeEconomics(ue: UnitEconomics, env: ToolEnv) {
  const { minNetMargin, minRoi } = env.gatekeeper.unitEconomics;
  const l = ue.landed;
  return {
    marketplace: ue.marketplace, currency: ue.currency, complete: ue.complete, missing: ue.missing, assumptions: ue.assumptions,
    grossPrice: r2(ue.grossPrice), vatRate: ue.vatRate, vatAmount: r2(ue.vatAmount), netRevenue: r2(ue.netRevenue),
    referralFee: r2(ue.referralFee), digitalServicesFee: r2(ue.digitalServicesFee),
    fulfillmentFee: r2(ue.fulfillmentFee), fulfillmentFeeEstimated: ue.fulfillmentFeeEstimated,
    storageCost: r2(ue.storageCost), affiliateCost: r2(ue.affiliateCost), returnsCost: r2(ue.returnsCost),
    landed: {
      goods: r2(l.goods), freight: r2(l.freight), insurance: r2(l.insurance), fixedShipmentCosts: r2(l.fixedShipmentCosts),
      customsValue: r2(l.customsValue), duty: r2(l.duty), additionalTariff: r2(l.additionalTariff), mpf: r2(l.mpf), hmf: r2(l.hmf),
      prep: r2(l.prep), inbound: r2(l.inbound), total: r2(l.total), importVatRecoverable: r2(l.importVatRecoverable), transitDays: l.transitDays,
    },
    totalCosts: r2(ue.totalCosts), netProfit: r2(ue.netProfit),
    netMargin: r4(ue.netMargin), roi: r4(ue.roi), breakEvenAcos: r4(ue.breakEvenAcos),
    knockoutThresholds: { minNetMargin, minRoi },
    passesMarginKnockout: ue.netMargin >= minNetMargin,
    passesRoiKnockout: ue.roi >= minRoi,
  };
}

// ─── calculate_unit_economics ────────────────────────────────────────────────
export const unitEconomicsTool = defineTool({
  name: "calculate_unit_economics",
  description:
    "Calcula la rentabilidad real por unidad vendida en un marketplace (P&L completo: IVA, comisión, tarifa de fulfilment, almacenaje, " +
    "afiliados, devoluciones, landed cost con aranceles/MPF/HMF) usando el candidato del contexto. Admite escenarios: precio de venta y " +
    "coste unitario alternativos. Devuelve margen neto, ROI, ACOS de equilibrio y si supera los knockouts del Gatekeeper.",
  input: z.object({
    marketplace: marketplaceSchema.optional().describe("Marketplace a calcular; por defecto el principal del candidato."),
    sellingPrice: z.number().positive().optional().describe("Precio de venta alternativo en divisa local (IVA incluido en UE)."),
    unitCost: z.number().positive().optional().describe("Coste unitario alternativo del proveedor (USD)."),
  }),
  run(input, env) {
    const c = requireCandidate(env);
    return summarizeEconomics(scenarioEconomics(c, input), env);
  },
});

// ─── price_sensitivity ───────────────────────────────────────────────────────
export const priceSensitivityTool = defineTool({
  name: "price_sensitivity",
  description:
    "Tabla de sensibilidad precio → beneficio, margen, ROI y ACOS de equilibrio entre dos precios, más el precio mínimo de equilibrio " +
    "(beneficio ≥ 0) y el precio mínimo que supera los knockouts de margen y ROI del Gatekeeper (búsqueda exhaustiva al céntimo).",
  input: z.object({
    marketplace: marketplaceSchema.optional(),
    minPrice: z.number().positive(),
    maxPrice: z.number().positive(),
    steps: z.number().int().min(2).max(21).default(6),
  }),
  run({ marketplace, minPrice, maxPrice, steps }, env) {
    if (maxPrice <= minPrice) throw new ToolError("maxPrice debe ser mayor que minPrice.");
    const c = requireCandidate(env);
    const { minNetMargin, minRoi } = env.gatekeeper.unitEconomics;
    const at = (price: number) => scenarioEconomics(c, { marketplace, sellingPrice: price });
    const rows = Array.from({ length: steps }, (_, i) => {
      const price = r2(minPrice + ((maxPrice - minPrice) * i) / (steps - 1));
      const ue = at(price);
      return { price, netProfit: r2(ue.netProfit), netMargin: r4(ue.netMargin), roi: r4(ue.roi), breakEvenAcos: r4(ue.breakEvenAcos) };
    });
    // Integer-cent scan: fee schedules have price bands, so profit is not strictly monotonic.
    const limit = Math.round(maxPrice * 300);
    let breakEvenPrice: number | null = null;
    let minPriceForKnockouts: number | null = null;
    for (let cents = 1; cents <= limit && (breakEvenPrice === null || minPriceForKnockouts === null); cents++) {
      const ue = at(cents / 100);
      if (breakEvenPrice === null && ue.netProfit >= 0) breakEvenPrice = cents / 100;
      if (minPriceForKnockouts === null && ue.netMargin >= minNetMargin && ue.roi >= minRoi) minPriceForKnockouts = cents / 100;
    }
    return {
      marketplace: marketplace ?? c.primaryMarketplace, currency: profileOf(marketplace ?? c.primaryMarketplace).currency,
      currentPrice: marketOf(c, marketplace).sellingPrice, rows, breakEvenPrice, minPriceForKnockouts,
      searchedUpTo: limit / 100, knockoutThresholds: { minNetMargin, minRoi },
    };
  },
});

// ─── fx_stress_test ──────────────────────────────────────────────────────────
export const fxStressTool = defineTool({
  name: "fx_stress_test",
  description:
    "Estrés de tipo de cambio: recalcula margen y ROI si el USD se aprecia/deprecia X % frente a EUR/GBP/CNY (el coste se paga en USD, " +
    "la venta se cobra en divisa local). Señala qué escenarios erosionan el margen por debajo del knockout y la apreciación máxima del USD " +
    "tolerable antes de perderlo.",
  input: z.object({
    marketplace: marketplaceSchema.optional(),
    usdShocksPct: z.array(z.number().min(-50).max(100)).min(1).max(12).default([-10, -5, 5, 10, 15])
      .describe("Variación del USD en %: +10 = el USD se aprecia un 10 % (más unidades de divisa local por USD)."),
  }),
  run({ marketplace, usdShocksPct }, env) {
    const c = requireCandidate(env);
    const id = marketplace ?? c.primaryMarketplace;
    const currency = profileOf(id).currency;
    const { minNetMargin } = env.gatekeeper.unitEconomics;
    const base = scenarioEconomics(c, { marketplace: id });
    const rows = [...usdShocksPct].sort((a, b) => a - b).map((shock) => {
      const ue = scenarioEconomics(c, { marketplace: id, fxMultiplier: 1 + shock / 100 });
      return {
        usdShockPct: shock, localPerUsd: r4(convert(1, "USD", currency, c.fx) * (currency === "USD" ? 1 : 1 + shock / 100)),
        netProfit: r2(ue.netProfit), netMargin: r4(ue.netMargin), roi: r4(ue.roi),
        marginDeltaPts: r4(ue.netMargin - base.netMargin), erodesBelowKnockout: ue.netMargin < minNetMargin,
      };
    });
    let maxUsdAppreciationPct: number | null = null;
    if (currency !== "USD" || c.sourcing.currency !== "USD") {
      if (base.netMargin >= minNetMargin) {
        maxUsdAppreciationPct = 100;
        for (let tenths = 1; tenths <= 1000; tenths++) {
          if (scenarioEconomics(c, { marketplace: id, fxMultiplier: 1 + tenths / 1000 }).netMargin < minNetMargin) {
            maxUsdAppreciationPct = (tenths - 1) / 10;
            break;
          }
        }
      } else maxUsdAppreciationPct = 0;
    }
    return {
      marketplace: id, currency, sourcingCurrency: c.sourcing.currency,
      exposed: currency !== c.sourcing.currency,
      baseNetMargin: r4(base.netMargin), minNetMargin, rows, maxUsdAppreciationPct,
    };
  },
});

// ─── plan_tiktok_affiliates ──────────────────────────────────────────────────
export const affiliatesTool = defineTool({
  name: "plan_tiktok_affiliates",
  description:
    "Colchón para afiliados de TikTok Shop: margen y ROI con distintas comisiones de afiliado y cuota de pedidos vía afiliados, y la " +
    "comisión máxima que mantiene el margen mínimo (con la cuota indicada y con el 100 % de pedidos vía afiliados).",
  input: z.object({
    marketplace: marketplaceSchema.optional(),
    commissionRates: z.array(z.number().min(0).max(0.6)).min(1).max(10).optional().describe("Fracciones: 0.15 = 15 %."),
    affiliateOrderShare: z.number().min(0).max(1).optional(),
  }),
  run({ marketplace, commissionRates, affiliateOrderShare }, env) {
    const c = requireCandidate(env);
    const id = marketplace ?? c.primaryMarketplace;
    const share = affiliateOrderShare ?? env.policy.affiliates.defaultOrderShare;
    const { minNetMargin } = env.gatekeeper.unitEconomics;
    const at = (rate: number, s: number) =>
      scenarioEconomics(c, { marketplace: id, market: { affiliateCommissionRate: rate, affiliateOrderShare: s } });
    const rows = (commissionRates ?? env.policy.affiliates.rates).map((rate) => {
      const ue = at(rate, share);
      return { commissionRate: rate, affiliateOrderShare: share, affiliateCostPerOrder: r2(ue.affiliateCost), netMargin: r4(ue.netMargin), roi: r4(ue.roi), meetsMinMargin: ue.netMargin >= minNetMargin };
    });
    const maxRate = (s: number): number | null => {
      if (s === 0) return env.policy.affiliates.maxRateScanned;
      let best: number | null = null;
      for (let bp = 0; bp <= env.policy.affiliates.maxRateScanned * 1000; bp += 5) {
        if (at(bp / 1000, s).netMargin >= minNetMargin) best = bp / 1000; else break;
      }
      return best;
    };
    return {
      marketplace: id, minNetMargin, rows,
      maxCommissionAtShare: maxRate(share),
      maxCommissionAllOrdersAffiliate: maxRate(1),
      note: profileOf(id).channel === "TIKTOK" ? null : "Marketplace no TikTok: el escenario es hipotético (canal de afiliados externo).",
    };
  },
});

// ─── batch_cash_flow ─────────────────────────────────────────────────────────
export const cashFlowTool = defineTool({
  name: "batch_cash_flow",
  description:
    "Flujo de caja de un lote de inventario desde la orden de compra: depósito y saldo al proveedor, flete, aduanas e IVA de importación " +
    "(recuperable), ventas diarias y liquidaciones del marketplace con su retraso. Devuelve necesidad máxima de caja, día de recuperación " +
    "de la inversión, días hasta agotar el lote, beneficio del lote y la curva semanal de caja acumulada.",
  input: z.object({
    marketplace: marketplaceSchema.optional(),
    units: z.number().int().positive().optional().describe("Unidades del lote; por defecto unidades por envío del candidato."),
    depositShare: z.number().min(0).max(1).optional(),
    dailySalesUnits: z.number().positive().optional().describe("Por defecto: cuota planificada del vendedor típico top-10 (monthlyUnits/30)."),
    payoutLagDays: z.number().int().min(0).max(90).optional(),
  }),
  run(input, env) {
    const c = requireCandidate(env);
    return batchCashFlow(c, input, env);
  },
});

export interface CashFlowEvent { day: number; concept: string; amount: number }

export function batchCashFlow(
  c: CandidateInput,
  input: { marketplace?: (typeof MARKETPLACES)[number]; units?: number; depositShare?: number; dailySalesUnits?: number; payoutLagDays?: number },
  env: ToolEnv,
) {
  const id = input.marketplace ?? c.primaryMarketplace;
  const profile = profileOf(id);
  const ue = scenarioEconomics(c, { marketplace: id });
  const l = ue.landed;
  const p = env.policy.cashFlow;
  const units = input.units ?? c.sourcing.unitsPerShipment;
  const deposit = input.depositShare ?? p.depositShare;
  const daily = input.dailySalesUnits ?? (c.signals.monthlyUnits / 30) * p.plannedShareOfTopSeller;
  if (daily <= 0) throw new ToolError("Ventas diarias = 0: indica dailySalesUnits.");
  const lag = input.payoutLagDays ?? p.payoutLagDays[profile.channel];
  const mfg = c.sourcing.manufacturingDays;
  const arrival = mfg + l.transitDays;
  const onSale = arrival + env.gatekeeper.leadTime.receivingDays;

  const events: CashFlowEvent[] = [];
  const push = (day: number, concept: string, amount: number) => { if (amount !== 0) events.push({ day, concept, amount }); };
  push(0, `Depósito proveedor (${Math.round(deposit * 100)} %)`, -deposit * l.goods * units);
  push(mfg, "Saldo proveedor + preparación", -((1 - deposit) * l.goods + l.prep) * units);
  push(mfg, "Flete, seguro y costes fijos de envío", -(l.freight + l.insurance + l.fixedShipmentCosts) * units);
  push(arrival, "Aranceles, MPF/HMF", -(l.duty + l.additionalTariff + l.mpf + l.hmf) * units);
  push(arrival, "IVA de importación (recuperable)", -l.importVatRecoverable * units);
  push(arrival, "Inbound / placement", -l.inbound * units);
  push(arrival + p.importVatRecoveryDays, "Recuperación IVA de importación", l.importVatRecoverable * units);

  // Cash in per unit sold = everything the marketplace pays out net of its fees, returns,
  // storage and affiliates = net profit + landed cost (landed cost was paid upfront above).
  const cashPerUnit = ue.netProfit + l.total;
  let remaining = units;
  let day = onSale;
  let payoutFirst: number | null = null;
  let payoutLast = 0;
  const salesByDay = new Map<number, number>();
  while (remaining > 1e-9) {
    const sold = Math.min(daily, remaining);
    salesByDay.set(day + lag, (salesByDay.get(day + lag) ?? 0) + sold * cashPerUnit);
    payoutFirst ??= day + lag;
    payoutLast = day + lag;
    remaining -= sold;
    day++;
  }
  const sellThroughDays = day - onSale;
  const horizon = Math.max(payoutLast, arrival + p.importVatRecoveryDays);
  const byDay = new Map<number, number>();
  for (const e of events) byDay.set(e.day, (byDay.get(e.day) ?? 0) + e.amount);
  for (const [d, a] of salesByDay) byDay.set(d, (byDay.get(d) ?? 0) + a);

  let cum = 0;
  let peak = 0;
  let peakDay = 0;
  let breakEvenDay: number | null = null;
  const curve: Array<{ day: number; cumulative: number }> = [];
  for (let d = 0; d <= horizon; d++) {
    cum += byDay.get(d) ?? 0;
    if (cum < peak) { peak = cum; peakDay = d; }
    if (breakEvenDay === null && d > peakDay && cum >= 0 && peak < 0) breakEvenDay = d;
    if (d % 7 === 0 || d === horizon) curve.push({ day: d, cumulative: r2(cum) });
  }
  const salesEvents = payoutFirst === null ? [] : [
    { day: payoutFirst, concept: `Primera liquidación ${profile.channel} (retraso ${lag} d)`, amount: r2((salesByDay.get(payoutFirst) ?? 0)) },
    { day: payoutLast, concept: "Última liquidación del lote", amount: r2((salesByDay.get(payoutLast) ?? 0)) },
  ];
  return {
    marketplace: id, currency: ue.currency, units, dailySalesUnits: r2(daily), payoutLagDays: lag,
    timeline: { purchaseOrder: 0, shipped: mfg, arrival, onSale, sellThroughDays, lastPayout: payoutLast },
    events: [...events.map((e) => ({ ...e, amount: r2(e.amount) })), ...salesEvents].sort((a, b) => a.day - b.day),
    cashPerUnitSold: r2(cashPerUnit),
    peakCashNeed: r2(-peak), peakDay, cashBreakEvenDay: breakEvenDay,
    batchProfit: r2(cum), batchRoi: r4(cum / (l.total * units)),
    curve,
  };
}

// ─── compare_supplier_quotes ─────────────────────────────────────────────────
export const supplierQuotesTool = defineTool({
  name: "compare_supplier_quotes",
  description:
    "Compara las cotizaciones de proveedores del contexto: para cada una recalcula landed cost, margen y ROI en el marketplace (reutilizando " +
    "el flete del candidato si la cotización no es DDP), lead time total, caja necesaria para el MOQ y avisos (MOQ > unidades por envío). " +
    "Ordena por ROI y, a igualdad, por lead time.",
  input: z.object({ marketplace: marketplaceSchema.optional() }),
  run({ marketplace }, env) {
    const c = requireCandidate(env);
    const quotes = env.ctx.quotes ?? [];
    if (quotes.length === 0) throw new ToolError("No hay cotizaciones de proveedores en el contexto.");
    const id = marketplace ?? c.primaryMarketplace;
    const receiving = env.gatekeeper.leadTime.receivingDays;
    const results = quotes.map((q) => {
      const warnings: string[] = [];
      let sourcing: Partial<SourcingInput>;
      if (q.incoterm === "DDP") {
        const dest = q.ddpRegion ?? profileOf(c.primaryMarketplace).region;
        if (dest !== profileOf(id).region) return { supplier: q.supplier, error: `Precio DDP con destino ${dest}: no vale para ${profileOf(id).region} (aranceles distintos).` };
        sourcing = { unitCost: q.unitCost, incoterm: "DDP", moq: q.moq, manufacturingDays: q.manufacturingDays, ddpTransitDays: q.ddpTransitDays ?? 0, freight: undefined };
      } else {
        if (!c.sourcing.freight) return { supplier: q.supplier, error: "Cotización FOB/EXW pero el candidato no tiene cotización de flete (es DDP)." };
        sourcing = { unitCost: q.unitCost, incoterm: q.incoterm, moq: q.moq, manufacturingDays: q.manufacturingDays };
        if (q.incoterm === "EXW") warnings.push("EXW: faltan gastos en origen (transporte a puerto, despacho de exportación); pide FOB.");
      }
      const ue = scenarioEconomics(c, { marketplace: id, sourcing });
      if (q.moq > c.sourcing.unitsPerShipment) warnings.push(`MOQ ${q.moq} > unidades por envío ${c.sourcing.unitsPerShipment}: más caja inmovilizada.`);
      const leadTimeDays = q.manufacturingDays + ue.landed.transitDays + receiving;
      if (leadTimeDays > env.gatekeeper.leadTime.knockoutDays) warnings.push(`Lead time ${leadTimeDays} d supera el knockout de ${env.gatekeeper.leadTime.knockoutDays} d.`);
      return {
        supplier: q.supplier, incoterm: q.incoterm, unitCost: q.unitCost, moq: q.moq,
        landedCost: r2(ue.landed.total), netProfit: r2(ue.netProfit), netMargin: r4(ue.netMargin), roi: r4(ue.roi),
        leadTimeDays, moqCashUsd: r2(q.moq * q.unitCost), passesKnockouts: ue.netMargin >= env.gatekeeper.unitEconomics.minNetMargin && ue.roi >= env.gatekeeper.unitEconomics.minRoi,
        warnings, notes: q.notes ?? null,
      };
    });
    const ok = results.filter((r): r is Extract<typeof r, { roi: number }> => "roi" in r)
      .sort((a, b) => b.roi - a.roi || a.leadTimeDays - b.leadTimeDays);
    const failed = results.filter((r) => "error" in r);
    const fastest = [...ok].sort((a, b) => a.leadTimeDays - b.leadTimeDays || b.roi - a.roi)[0] ?? null;
    return {
      marketplace: id, currency: profileOf(id).currency, ranking: ok.map((r, i) => ({ rank: i + 1, ...r })), failed,
      bestByRoi: ok[0]?.supplier ?? null, fastest: fastest?.supplier ?? null,
    };
  },
});
