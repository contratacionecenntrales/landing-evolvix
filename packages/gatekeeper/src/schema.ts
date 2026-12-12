import { z } from "zod";
import { MARKETPLACES } from "./types.js";

const rate = z.number().min(0).max(1);
const nonNeg = z.number().finite().min(0);
const pos = z.number().finite().positive();
const currency = z.enum(["USD", "EUR", "GBP", "CNY"]);
const marketplace = z.enum(MARKETPLACES);

export const dimensionsSchema = z.object({
  lengthCm: pos, widthCm: pos, heightCm: pos, weightKg: pos,
});

export const attributesSchema = z.object({
  fragile: z.boolean(), containsBattery: z.boolean(), lithiumBattery: z.boolean(), containsLiquid: z.boolean(),
  aerosol: z.boolean(), containsChemicals: z.boolean(), isElectrical: z.boolean(), isWireless: z.boolean(),
  isChildrenProduct: z.boolean(), isToy: z.boolean(), foodContact: z.boolean(), isCosmetic: z.boolean(),
  isDietarySupplement: z.boolean(), isMedicalDevice: z.boolean(), isTextile: z.boolean(),
}).refine((a) => !a.lithiumBattery || a.containsBattery, { message: "lithiumBattery implies containsBattery" });

const freightSchema = z.object({
  mode: z.enum(["SEA_LCL", "SEA_FCL", "AIR", "EXPRESS"]),
  ratePerCbm: nonNeg.optional(), ratePerKg: nonNeg.optional(), currency,
  transitDays: nonNeg, fixedCostPerShipment: nonNeg, insuranceRate: rate,
}).refine((f) => (f.mode.startsWith("SEA") ? f.ratePerCbm !== undefined : f.ratePerKg !== undefined), {
  message: "Sea freight requires ratePerCbm; air/express requires ratePerKg",
});

export const sourcingSchema = z.object({
  unitCost: pos, currency, incoterm: z.enum(["EXW", "FOB", "DDP"]), originCountry: z.string().length(2),
  moq: z.number().int().positive(), unitsPerShipment: z.number().int().positive(),
  manufacturingDays: nonNeg, freight: freightSchema.optional(), ddpTransitDays: nonNeg.optional(),
  prepCostPerUnit: nonNeg,
}).refine((s) => (s.incoterm === "DDP" ? s.ddpTransitDays !== undefined : s.freight !== undefined), {
  message: "DDP requires ddpTransitDays; EXW/FOB require a freight quote",
});

export const marketSchema = z.object({
  marketplace, sellingPrice: pos, dutyRate: rate, additionalTariffRate: z.number().min(0).max(5),
  returnRate: rate, unsellableReturnShare: rate, avgMonthsInStorage: nonNeg,
  referralRate: rate.optional(), fulfillmentFee: nonNeg.optional(), vatRate: rate.optional(),
  storageCostPerUnitMonth: nonNeg.optional(), inboundFeePerUnit: nonNeg.optional(),
  returnProcessingFee: nonNeg.optional(), affiliateCommissionRate: rate.optional(), affiliateOrderShare: rate.optional(),
  feeSource: z.object({ referral: z.string().min(1).max(200).optional(), fulfillment: z.string().min(1).max(200).optional() }).optional(),
});

const competitorSchema = z.object({
  asin: z.string().optional(), price: pos, reviews: z.number().int().min(0), rating: z.number().min(0).max(5),
  monthlyRevenue: nonNeg, isAmazonRetail: z.boolean(), isEstablishedBrand: z.boolean(),
});

export const candidateSchema = z.object({
  id: z.string().min(1),
  product: z.object({ name: z.string().min(1), category: z.string().min(1), dimensions: dimensionsSchema, attributes: attributesSchema }),
  sourcing: sourcingSchema,
  primaryMarketplace: marketplace,
  markets: z.array(marketSchema).min(1),
  signals: z.object({
    monthlyUnits: nonNeg, bsr90dAvg: nonNeg, bsr365dAvg: nonNeg,
    monthlySales12m: z.array(nonNeg),
    tiktokTrendGrowth30d: z.number().min(-1).optional(),
    competitors: z.array(competitorSchema),
    keywords: z.array(z.object({ keyword: z.string(), searchVolume: nonNeg, cpc: nonNeg })),
    ppcConversionRate: rate,
  }),
  social: z.object({
    avgEngagementRate: rate,
    demoability3s: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
  }).optional(),
  reviews: z.object({
    defectClusters: z.array(z.object({ theme: z.string(), shareOfNegativeReviews: rate, solvable: z.boolean(), fixCostPerUnit: nonNeg })),
  }).optional(),
  legal: z.object({
    patentRisk: z.enum(["NONE", "LOW", "MEDIUM", "HIGH"]), trademarkConflict: z.boolean(), gatedCategory: z.boolean(),
    certificationStatus: z.record(z.string(), z.enum(["OBTAINED", "FEASIBLE", "NOT_FEASIBLE"])).optional(),
  }),
  fx: z.object({ USD: z.literal(1), EUR: pos, GBP: pos, CNY: pos }),
}).superRefine((c, ctx) => {
  if (!c.markets.some((m) => m.marketplace === c.primaryMarketplace)) {
    ctx.addIssue({ code: "custom", path: ["markets"], message: `primaryMarketplace ${c.primaryMarketplace} must be in markets` });
  }
  const seen = new Set<string>();
  for (const m of c.markets) {
    if (seen.has(m.marketplace)) ctx.addIssue({ code: "custom", path: ["markets"], message: `duplicate marketplace ${m.marketplace}` });
    seen.add(m.marketplace);
  }
});
