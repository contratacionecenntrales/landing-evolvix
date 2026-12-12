import type { CandidateInput, Competitor, FxRates, ProductAttributes } from "../types.js";

/**
 * SANDBOX candidates — realistic, deterministic market snapshots used when no Helium 10 /
 * SP-API credentials are configured (EVOLVIX_MODE=SANDBOX). Values are representative of
 * real niches (price bands, review counts, fee levels) but are NOT live data.
 */
export const SANDBOX_FX: FxRates = { USD: 1, EUR: 0.92, GBP: 0.79, CNY: 7.2 };

export const NO_ATTRIBUTES: ProductAttributes = {
  fragile: false, containsBattery: false, lithiumBattery: false, containsLiquid: false, aerosol: false,
  containsChemicals: false, isElectrical: false, isWireless: false, isChildrenProduct: false, isToy: false,
  foodContact: false, isCosmetic: false, isDietarySupplement: false, isMedicalDevice: false, isTextile: false,
};

const comp = (price: number, reviews: number, rating: number, monthlyRevenue: number, extra: Partial<Competitor> = {}): Competitor => ({
  price, reviews, rating, monthlyRevenue, isAmazonRetail: false, isEstablishedBrand: false, ...extra,
});

/** Collapsible silicone food-storage set — a light, stable, differentiable kitchen niche. */
export const SILICONE_CONTAINERS: CandidateInput = {
  id: "sbx-silicone-containers",
  product: {
    name: "Collapsible Silicone Food Storage Containers (4-pack)",
    category: "Home & Kitchen > Food Storage",
    dimensions: { lengthCm: 20, widthCm: 15, heightCm: 8, weightKg: 0.55 },
    attributes: { ...NO_ATTRIBUTES, foodContact: true },
  },
  sourcing: {
    unitCost: 3.1, currency: "USD", incoterm: "FOB", originCountry: "CN", moq: 1000, unitsPerShipment: 2000,
    manufacturingDays: 20, prepCostPerUnit: 0.25,
    freight: { mode: "SEA_LCL", ratePerCbm: 120, currency: "USD", transitDays: 30, fixedCostPerShipment: 1200, insuranceRate: 0.004 },
  },
  primaryMarketplace: "AMAZON_US",
  markets: [
    { marketplace: "AMAZON_US", sellingPrice: 24.99, dutyRate: 0.034, additionalTariffRate: 0.25, returnRate: 0.04,
      unsellableReturnShare: 0.5, avgMonthsInStorage: 2, inboundFeePerUnit: 0.3 },
    { marketplace: "TIKTOK_US", sellingPrice: 24.99, dutyRate: 0.034, additionalTariffRate: 0.25, returnRate: 0.06,
      unsellableReturnShare: 0.5, avgMonthsInStorage: 2, fulfillmentFee: 3.58, inboundFeePerUnit: 0.3,
      affiliateCommissionRate: 0.18, affiliateOrderShare: 0.6 },
    { marketplace: "WALMART_US", sellingPrice: 24.97, dutyRate: 0.034, additionalTariffRate: 0.25, returnRate: 0.05,
      unsellableReturnShare: 0.5, avgMonthsInStorage: 2, fulfillmentFee: 4.45, storageCostPerUnitMonth: 0.06, inboundFeePerUnit: 0.3 },
    { marketplace: "AMAZON_DE", sellingPrice: 26.99, dutyRate: 0.065, additionalTariffRate: 0, returnRate: 0.06,
      unsellableReturnShare: 0.5, avgMonthsInStorage: 2, fulfillmentFee: 4.2, storageCostPerUnitMonth: 0.09, inboundFeePerUnit: 0.25 },
    { marketplace: "AMAZON_UK", sellingPrice: 22.99, dutyRate: 0.06, additionalTariffRate: 0, returnRate: 0.05,
      unsellableReturnShare: 0.5, avgMonthsInStorage: 2, fulfillmentFee: 3.3, storageCostPerUnitMonth: 0.08, inboundFeePerUnit: 0.2 },
  ],
  signals: {
    monthlyUnits: 650, bsr90dAvg: 1800, bsr365dAvg: 2300,
    monthlySales12m: [9800, 9400, 10100, 10400, 10900, 11200, 10800, 10600, 11000, 11800, 12900, 12400],
    tiktokTrendGrowth30d: 0.18,
    competitors: [
      comp(29.99, 4210, 4.4, 61000, { isEstablishedBrand: true }), comp(24.99, 1890, 4.3, 38000),
      comp(21.99, 640, 4.2, 22500), comp(26.99, 310, 4.3, 18800), comp(19.99, 95, 4.0, 9100),
      comp(34.99, 1420, 4.5, 27400, { isEstablishedBrand: true }), comp(22.49, 58, 4.1, 6200),
      comp(17.99, 33, 3.9, 4800), comp(27.99, 88, 4.2, 7300), comp(23.99, 12, 4.0, 2100),
    ],
    keywords: [
      { keyword: "collapsible food containers", searchVolume: 18200, cpc: 0.92 },
      { keyword: "silicone food storage containers", searchVolume: 14900, cpc: 1.05 },
      { keyword: "collapsible containers with lids", searchVolume: 6100, cpc: 0.81 },
      { keyword: "silicone lunch containers", searchVolume: 4300, cpc: 0.88 },
      { keyword: "camping food containers collapsible", searchVolume: 2200, cpc: 0.74 },
    ],
    ppcConversionRate: 0.12,
  },
  social: { avgEngagementRate: 0.065, demoability3s: 5 },
  reviews: {
    defectClusters: [
      { theme: "Tapas que gotean", shareOfNegativeReviews: 0.32, solvable: true, fixCostPerUnit: 0.15 },
      { theme: "Olor a silicona", shareOfNegativeReviews: 0.12, solvable: true, fixCostPerUnit: 0.05 },
      { theme: "Grietas tras lavavajillas", shareOfNegativeReviews: 0.15, solvable: false, fixCostPerUnit: 0 },
    ],
  },
  legal: { patentRisk: "LOW", trademarkConflict: false, gatedCategory: false },
  fx: SANDBOX_FX,
};

/** Rechargeable neck fan — seasonal, lithium battery, crowded. */
export const NECK_FAN: CandidateInput = {
  id: "sbx-neck-fan",
  product: {
    name: "Bladeless Rechargeable Neck Fan",
    category: "Home & Kitchen > Heating, Cooling & Air Quality",
    dimensions: { lengthCm: 22, widthCm: 20, heightCm: 7, weightKg: 0.36 },
    attributes: { ...NO_ATTRIBUTES, isElectrical: true, containsBattery: true, lithiumBattery: true },
  },
  sourcing: {
    unitCost: 7.4, currency: "USD", incoterm: "FOB", originCountry: "CN", moq: 500, unitsPerShipment: 1500,
    manufacturingDays: 25, prepCostPerUnit: 0.3,
    freight: { mode: "SEA_LCL", ratePerCbm: 135, currency: "USD", transitDays: 32, fixedCostPerShipment: 1100, insuranceRate: 0.004 },
  },
  primaryMarketplace: "AMAZON_US",
  markets: [
    { marketplace: "AMAZON_US", sellingPrice: 29.99, dutyRate: 0.047, additionalTariffRate: 0.25, returnRate: 0.08,
      unsellableReturnShare: 0.6, avgMonthsInStorage: 3, inboundFeePerUnit: 0.3 },
    { marketplace: "AMAZON_DE", sellingPrice: 32.99, dutyRate: 0.032, additionalTariffRate: 0, returnRate: 0.1,
      unsellableReturnShare: 0.6, avgMonthsInStorage: 3, fulfillmentFee: 4.1, storageCostPerUnitMonth: 0.1 },
  ],
  signals: {
    monthlyUnits: 900, bsr90dAvg: 3100, bsr365dAvg: 2200,
    monthlySales12m: [900, 1100, 2500, 6800, 14800, 23900, 26100, 17200, 5200, 1400, 1100, 1300],
    tiktokTrendGrowth30d: -0.12,
    competitors: [
      comp(29.99, 18400, 4.2, 210000, { isEstablishedBrand: true }), comp(39.99, 9800, 4.3, 160000, { isEstablishedBrand: true }),
      comp(25.99, 5400, 4.0, 94000), comp(27.99, 3300, 4.1, 61000), comp(22.99, 2100, 3.9, 42000),
      comp(32.99, 1200, 4.2, 28000, { isAmazonRetail: true }), comp(24.99, 760, 4.0, 15000),
      comp(19.99, 410, 3.8, 9000), comp(34.99, 260, 4.1, 7000), comp(28.99, 140, 3.9, 5200),
    ],
    keywords: [
      { keyword: "neck fan", searchVolume: 98000, cpc: 1.65 },
      { keyword: "portable neck fan", searchVolume: 41000, cpc: 1.42 },
      { keyword: "bladeless neck fan", searchVolume: 12000, cpc: 1.38 },
    ],
    ppcConversionRate: 0.09,
  },
  social: { avgEngagementRate: 0.041, demoability3s: 4 },
  reviews: {
    defectClusters: [
      { theme: "Batería dura poco", shareOfNegativeReviews: 0.38, solvable: true, fixCostPerUnit: 1.6 },
      { theme: "Ruidoso", shareOfNegativeReviews: 0.22, solvable: true, fixCostPerUnit: 0.4 },
    ],
  },
  legal: { patentRisk: "MEDIUM", trademarkConflict: false, gatedCategory: false },
  fx: SANDBOX_FX,
};

/** Ergonomic office chair — oversize, heavy, low ROI. */
export const OFFICE_CHAIR: CandidateInput = {
  id: "sbx-office-chair",
  product: {
    name: "Ergonomic Mesh Office Chair",
    category: "Office Products > Chairs",
    dimensions: { lengthCm: 68, widthCm: 62, heightCm: 34, weightKg: 16.5 },
    attributes: { ...NO_ATTRIBUTES },
  },
  sourcing: {
    unitCost: 38, currency: "USD", incoterm: "FOB", originCountry: "CN", moq: 200, unitsPerShipment: 400,
    manufacturingDays: 35, prepCostPerUnit: 0.5,
    freight: { mode: "SEA_FCL", ratePerCbm: 95, currency: "USD", transitDays: 38, fixedCostPerShipment: 1500, insuranceRate: 0.004 },
  },
  primaryMarketplace: "AMAZON_US",
  markets: [
    { marketplace: "AMAZON_US", sellingPrice: 149.99, dutyRate: 0, additionalTariffRate: 0.25, returnRate: 0.09,
      unsellableReturnShare: 0.4, avgMonthsInStorage: 3, inboundFeePerUnit: 2.5 },
  ],
  signals: {
    monthlyUnits: 420, bsr90dAvg: 5200, bsr365dAvg: 5000,
    monthlySales12m: [8200, 7900, 8100, 7600, 7400, 7300, 7800, 8900, 8600, 7700, 8300, 8800],
    competitors: [
      comp(199.99, 22000, 4.4, 420000, { isEstablishedBrand: true }), comp(129.99, 15800, 4.3, 310000, { isEstablishedBrand: true }),
      comp(159.99, 6400, 4.2, 150000), comp(139.99, 3900, 4.1, 98000), comp(119.99, 2100, 4.0, 61000),
      comp(179.99, 1300, 4.3, 52000), comp(109.99, 800, 3.9, 30000),
    ],
    keywords: [
      { keyword: "ergonomic office chair", searchVolume: 160000, cpc: 2.9 },
      { keyword: "mesh office chair", searchVolume: 38000, cpc: 2.4 },
    ],
    ppcConversionRate: 0.07,
  },
  social: { avgEngagementRate: 0.028, demoability3s: 2 },
  reviews: { defectClusters: [{ theme: "Ruedas débiles", shareOfNegativeReviews: 0.2, solvable: true, fixCostPerUnit: 1.2 }] },
  legal: { patentRisk: "LOW", trademarkConflict: false, gatedCategory: false },
  fx: SANDBOX_FX,
};

/** Magnesium glycinate gummies — the regulated supplements example (US + EU), DDP. */
export const MAGNESIUM_GUMMIES: CandidateInput = {
  id: "sbx-magnesium-gummies",
  product: {
    name: "Magnesium Glycinate Gummies 60ct",
    category: "Health & Household > Vitamins & Dietary Supplements",
    dimensions: { lengthCm: 12, widthCm: 7, heightCm: 7, weightKg: 0.21 },
    attributes: { ...NO_ATTRIBUTES, isDietarySupplement: true },
  },
  sourcing: {
    unitCost: 3.85, currency: "USD", incoterm: "DDP", originCountry: "US", moq: 3000, unitsPerShipment: 3000,
    manufacturingDays: 21, ddpTransitDays: 7, prepCostPerUnit: 0.12,
  },
  primaryMarketplace: "AMAZON_US",
  markets: [
    { marketplace: "AMAZON_US", sellingPrice: 22.99, referralRate: 0.15, dutyRate: 0, additionalTariffRate: 0, returnRate: 0.02,
      unsellableReturnShare: 1, avgMonthsInStorage: 1.5, inboundFeePerUnit: 0.27 },
    { marketplace: "TIKTOK_US", sellingPrice: 21.99, dutyRate: 0, additionalTariffRate: 0, returnRate: 0.03,
      unsellableReturnShare: 1, avgMonthsInStorage: 1.5, fulfillmentFee: 3.2, affiliateCommissionRate: 0.2, affiliateOrderShare: 0.7 },
    { marketplace: "AMAZON_DE", sellingPrice: 21.99, referralRate: 0.15, vatRate: 0.07, dutyRate: 0, additionalTariffRate: 0,
      returnRate: 0.02, unsellableReturnShare: 1, avgMonthsInStorage: 1.5, fulfillmentFee: 3.35, storageCostPerUnitMonth: 0.03 },
  ],
  signals: {
    monthlyUnits: 1400, bsr90dAvg: 950, bsr365dAvg: 1350,
    monthlySales12m: [16200, 15100, 15800, 15400, 15900, 16300, 16800, 17200, 17900, 18400, 18900, 21100],
    tiktokTrendGrowth30d: 0.42,
    competitors: [
      comp(24.99, 12400, 4.5, 280000, { isEstablishedBrand: true }), comp(19.99, 8800, 4.4, 190000, { isEstablishedBrand: true }),
      comp(22.99, 3100, 4.3, 88000), comp(27.99, 1900, 4.4, 62000), comp(18.99, 610, 4.2, 31000),
      comp(29.99, 450, 4.5, 27000), comp(21.49, 190, 4.1, 12000), comp(16.99, 75, 4.0, 6500),
      comp(25.99, 64, 4.3, 5900), comp(23.49, 21, 4.2, 2100),
    ],
    keywords: [
      { keyword: "magnesium glycinate gummies", searchVolume: 52000, cpc: 1.9 },
      { keyword: "magnesium gummies", searchVolume: 88000, cpc: 2.1 },
      { keyword: "magnesium for sleep", searchVolume: 31000, cpc: 1.75 },
    ],
    ppcConversionRate: 0.16,
  },
  social: { avgEngagementRate: 0.072, demoability3s: 3 },
  reviews: {
    defectClusters: [
      { theme: "Sabor artificial / azúcar", shareOfNegativeReviews: 0.29, solvable: true, fixCostPerUnit: 0.2 },
      { theme: "Gomitas pegadas por calor", shareOfNegativeReviews: 0.18, solvable: true, fixCostPerUnit: 0.12 },
    ],
  },
  legal: { patentRisk: "NONE", trademarkConflict: false, gatedCategory: true },
  fx: SANDBOX_FX,
};

export const SANDBOX_CANDIDATES: readonly CandidateInput[] = [SILICONE_CONTAINERS, NECK_FAN, OFFICE_CHAIR, MAGNESIUM_GUMMIES];
