/**
 * Builds fixtures/bulk/candidatos-sandbox.csv: the SANDBOX batch for the bulk analysis (análisis masivo).
 * 15 product archetypes × 4 sourcing/market variants = 60 candidates, all derived with fixed arithmetic
 * (no randomness): price bands, review curves and fees are representative of real niches, NOT live data.
 * Three deliberately broken rows are appended to show row-level validation.
 *   npx tsx packages/connectors/scripts/build-bulk-fixture.ts
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { NO_ATTRIBUTES, SANDBOX_FX, type CandidateInput, type Competitor, type MarketEconomicsInput, type ProductAttributes } from "@evolvix/gatekeeper";
import { candidatesToBulkCsv } from "../src/index.js";

interface Archetype {
  slug: string; name: string; category: string;
  dims: [number, number, number, number]; attrs?: Partial<ProductAttributes>;
  cost: number; price: number; duty: number; monthlyUnits: number; reviewScale: number;
  season: number; tiktok: number; engagement: number; demo: 1 | 2 | 3 | 4 | 5; patent?: "NONE" | "LOW" | "MEDIUM" | "HIGH";
  kw: string; volume: number; cpc: number; brands: number; retail?: boolean; defect?: [string, number, boolean, number];
}

const A: Archetype[] = [
  { slug: "silicone-lids", name: "Silicone Stretch Lids (12-pack)", category: "Home & Kitchen > Food Storage", dims: [18, 14, 4, 0.32], attrs: { foodContact: true }, cost: 1.9, price: 16.99, duty: 0.034, monthlyUnits: 820, reviewScale: 900, season: 0.08, tiktok: 0.22, engagement: 0.071, demo: 5, kw: "silicone stretch lids", volume: 21000, cpc: 0.84, brands: 1, defect: ["tears after a month", 0.31, true, 0.12] },
  { slug: "slow-feeder", name: "Slow Feeder Dog Bowl, Anti-Choke Maze", category: "Pet Supplies > Dogs > Bowls", dims: [24, 24, 7, 0.45], cost: 2.4, price: 19.99, duty: 0.034, monthlyUnits: 1100, reviewScale: 1500, season: 0.05, tiktok: 0.31, engagement: 0.064, demo: 5, kw: "slow feeder dog bowl", volume: 46000, cpc: 1.12, brands: 2, defect: ["slides on the floor", 0.27, true, 0.18] },
  { slug: "led-desk-lamp", name: "LED Desk Lamp with USB-C Charging Port", category: "Home & Office > Lighting", dims: [42, 16, 9, 1.1], attrs: { isElectrical: true }, cost: 7.8, price: 34.99, duty: 0.039, monthlyUnits: 640, reviewScale: 2600, season: 0.12, tiktok: 0.04, engagement: 0.022, demo: 3, kw: "led desk lamp", volume: 74000, cpc: 1.48, brands: 4, retail: true },
  { slug: "resistance-bands", name: "Fabric Resistance Bands Set (5 levels)", category: "Sports > Fitness > Bands", dims: [20, 15, 5, 0.38], attrs: { isTextile: true }, cost: 2.1, price: 21.99, duty: 0.06, monthlyUnits: 1500, reviewScale: 3100, season: 0.22, tiktok: 0.12, engagement: 0.048, demo: 4, kw: "resistance bands", volume: 165000, cpc: 1.21, brands: 4 },
  { slug: "bamboo-board", name: "Bamboo Cutting Board Set with Juice Groove", category: "Home & Kitchen > Cutting Boards", dims: [40, 28, 5, 2.1], attrs: { foodContact: true }, cost: 6.2, price: 32.99, duty: 0.032, monthlyUnits: 700, reviewScale: 2200, season: 0.18, tiktok: 0.02, engagement: 0.019, demo: 2, kw: "bamboo cutting board", volume: 52000, cpc: 1.05, brands: 3 },
  { slug: "car-organizer", name: "Car Back Seat Organizer with Tablet Holder", category: "Automotive > Interior Accessories", dims: [30, 22, 6, 0.9], attrs: { isTextile: true }, cost: 3.6, price: 24.99, duty: 0.07, monthlyUnits: 560, reviewScale: 1300, season: 0.15, tiktok: 0.09, engagement: 0.041, demo: 4, kw: "car seat organizer", volume: 33000, cpc: 0.95, brands: 2 },
  { slug: "insulated-tumbler", name: "Insulated Tumbler 40 oz with Handle", category: "Kitchen > Drinkware", dims: [28, 12, 12, 0.62], attrs: { foodContact: true }, cost: 3.9, price: 29.99, duty: 0.072, monthlyUnits: 2400, reviewScale: 6800, season: 0.1, tiktok: 0.4, engagement: 0.088, demo: 4, kw: "40 oz tumbler with handle", volume: 210000, cpc: 1.65, brands: 5, retail: true, patent: "MEDIUM" },
  { slug: "garden-kneeler", name: "Foldable Garden Kneeler and Seat", category: "Patio & Garden > Gardening Tools", dims: [60, 30, 12, 3.4], cost: 9.5, price: 44.99, duty: 0.04, monthlyUnits: 380, reviewScale: 900, season: 0.45, tiktok: 0.06, engagement: 0.03, demo: 4, kw: "garden kneeler", volume: 27000, cpc: 1.3, brands: 1 },
  { slug: "cable-box", name: "Cable Management Box with Lid", category: "Home & Office > Cable Management", dims: [33, 15, 14, 0.85], cost: 3.1, price: 22.99, duty: 0.053, monthlyUnits: 690, reviewScale: 1700, season: 0.06, tiktok: 0.05, engagement: 0.027, demo: 3, kw: "cable management box", volume: 40000, cpc: 0.88, brands: 2 },
  { slug: "pet-hair-roller", name: "Reusable Pet Hair Remover Roller", category: "Pet Supplies > Grooming", dims: [26, 12, 8, 0.36], cost: 2.2, price: 24.99, duty: 0.034, monthlyUnits: 1900, reviewScale: 5200, season: 0.07, tiktok: 0.35, engagement: 0.092, demo: 5, kw: "pet hair remover", volume: 135000, cpc: 1.35, brands: 3, patent: "MEDIUM" },
  { slug: "ice-roller", name: "Facial Ice Roller, Stainless Steel", category: "Beauty > Skin Care Tools", dims: [16, 8, 6, 0.22], attrs: { isCosmetic: true }, cost: 1.6, price: 15.99, duty: 0.0, monthlyUnits: 1300, reviewScale: 2100, season: 0.09, tiktok: 0.27, engagement: 0.081, demo: 5, kw: "ice roller for face", volume: 90000, cpc: 0.92, brands: 2 },
  { slug: "spice-rack", name: "Magnetic Spice Rack for Refrigerator (4-pack)", category: "Home & Kitchen > Storage", dims: [30, 20, 8, 1.3], cost: 4.4, price: 27.99, duty: 0.034, monthlyUnits: 520, reviewScale: 800, season: 0.08, tiktok: 0.14, engagement: 0.052, demo: 4, kw: "magnetic spice rack", volume: 24000, cpc: 0.97, brands: 1 },
  { slug: "baby-teether", name: "Silicone Baby Teether Toy (3-pack)", category: "Baby > Teethers", dims: [15, 12, 4, 0.15], attrs: { isChildrenProduct: true, foodContact: true, isToy: true }, cost: 1.3, price: 13.99, duty: 0.0, monthlyUnits: 1400, reviewScale: 3800, season: 0.04, tiktok: 0.11, engagement: 0.044, demo: 3, kw: "baby teether", volume: 110000, cpc: 1.02, brands: 4 },
  { slug: "massage-gun", name: "Mini Massage Gun, Rechargeable", category: "Health > Massagers", dims: [18, 14, 8, 0.7], attrs: { isElectrical: true, containsBattery: true, lithiumBattery: true }, cost: 14.5, price: 39.99, duty: 0.0, monthlyUnits: 900, reviewScale: 7400, season: 0.2, tiktok: 0.08, engagement: 0.035, demo: 4, kw: "mini massage gun", volume: 88000, cpc: 2.1, brands: 5, retail: true, patent: "LOW" },
  { slug: "shoe-rack", name: "Stackable Shoe Rack, 4 Tiers", category: "Home > Closet Storage", dims: [70, 32, 10, 4.6], cost: 8.9, price: 34.99, duty: 0.032, monthlyUnits: 610, reviewScale: 2900, season: 0.07, tiktok: 0.03, engagement: 0.02, demo: 2, kw: "shoe rack", volume: 300000, cpc: 1.18, brands: 4 },
];

const r2 = (x: number) => Math.round(x * 100) / 100;
const SEA = (rate = 120): NonNullable<CandidateInput["sourcing"]["freight"]> => ({ mode: "SEA_LCL", ratePerCbm: rate, currency: "USD", transitDays: 32, fixedCostPerShipment: 1200, insuranceRate: 0.004 });
const AIR: NonNullable<CandidateInput["sourcing"]["freight"]> = { mode: "AIR", ratePerKg: 6.5, currency: "USD", transitDays: 9, fixedCostPerShipment: 450, insuranceRate: 0.004 };

function competitors(a: Archetype): Competitor[] {
  // 10 sellers: prices fan out ±25 % around the archetype price; reviews and revenue decay geometrically by rank
  return Array.from({ length: 10 }, (_, i) => ({
    price: r2(a.price * (0.78 + ((i * 7) % 10) * 0.05)),
    reviews: Math.round(a.reviewScale * Math.pow(0.62, i)),
    rating: r2(4.6 - (i % 4) * 0.15),
    monthlyRevenue: Math.round(a.price * a.monthlyUnits * 1.9 * Math.pow(0.72, i)),
    isAmazonRetail: !!a.retail && i === 2,
    isEstablishedBrand: i < a.brands,
  }));
}

function sales12m(a: Archetype): number[] {
  // niche sales: base × (1 + seasonal amplitude × cos), peak in month 11 (Nov) — deterministic
  const base = a.monthlyUnits * 14;
  return Array.from({ length: 12 }, (_, m) => Math.round(base * (1 + a.season * Math.cos(((m - 10) / 12) * 2 * Math.PI))));
}

function market(a: Archetype, mp: MarketEconomicsInput["marketplace"], priceUs: number): MarketEconomicsInput {
  const w = a.dims[3];
  if (mp === "AMAZON_US") return { marketplace: mp, sellingPrice: priceUs, dutyRate: a.duty, additionalTariffRate: 0.25, returnRate: 0.05, unsellableReturnShare: 0.5, avgMonthsInStorage: 2, inboundFeePerUnit: 0.3 };
  if (mp === "AMAZON_DE") return { marketplace: mp, sellingPrice: r2(priceUs * 1.07), dutyRate: a.duty + 0.025, additionalTariffRate: 0, returnRate: 0.07, unsellableReturnShare: 0.5, avgMonthsInStorage: 2, fulfillmentFee: r2(3.1 + 1.9 * w), storageCostPerUnitMonth: 0.09, inboundFeePerUnit: 0.25 };
  if (mp === "AMAZON_UK") return { marketplace: mp, sellingPrice: r2(priceUs * 0.92), dutyRate: a.duty + 0.02, additionalTariffRate: 0, returnRate: 0.06, unsellableReturnShare: 0.5, avgMonthsInStorage: 2, fulfillmentFee: r2(2.7 + 1.6 * w), storageCostPerUnitMonth: 0.08, inboundFeePerUnit: 0.2 };
  if (mp === "TIKTOK_US") return { marketplace: mp, sellingPrice: priceUs, dutyRate: a.duty, additionalTariffRate: 0.25, returnRate: 0.07, unsellableReturnShare: 0.5, avgMonthsInStorage: 2, fulfillmentFee: r2(3.3 + 1.5 * w), inboundFeePerUnit: 0.3, affiliateCommissionRate: 0.18, affiliateOrderShare: 0.6 };
  return { marketplace: mp, sellingPrice: r2(priceUs * 0.99), dutyRate: a.duty, additionalTariffRate: 0.25, returnRate: 0.06, unsellableReturnShare: 0.5, avgMonthsInStorage: 2, fulfillmentFee: r2(3.9 + 1.7 * w), storageCostPerUnitMonth: 0.06, inboundFeePerUnit: 0.3 };
}

const VARIANTS = [
  { key: "us-sea", label: "Amazon US · marítimo", markets: ["AMAZON_US"] as const, priceF: 1, costF: 1, freight: "SEA" as const },
  { key: "global-sea", label: "US + DE + UK + TikTok · marítimo", markets: ["AMAZON_US", "AMAZON_DE", "AMAZON_UK", "TIKTOK_US"] as const, priceF: 1.1, costF: 1, freight: "SEA" as const },
  { key: "us-air", label: "Amazon US + Walmart · aéreo", markets: ["AMAZON_US", "WALMART_US"] as const, priceF: 1, costF: 0.95, freight: "AIR" as const },
  { key: "us-ddp", label: "Amazon US · DDP del proveedor", markets: ["AMAZON_US"] as const, priceF: 0.95, costF: 1.42, freight: "DDP" as const },
];

const candidates: CandidateInput[] = [];
for (const a of A) for (const v of VARIANTS) {
  const priceUs = r2(a.price * v.priceF);
  const unitCost = r2(a.cost * v.costF);
  candidates.push({
    id: `blk-${a.slug}-${v.key}`,
    product: { name: `${a.name} — ${v.label}`, category: a.category, dimensions: { lengthCm: a.dims[0], widthCm: a.dims[1], heightCm: a.dims[2], weightKg: a.dims[3] }, attributes: { ...NO_ATTRIBUTES, ...a.attrs } },
    sourcing: {
      unitCost, currency: "USD", incoterm: v.freight === "DDP" ? "DDP" : "FOB", originCountry: "CN", moq: a.cost > 8 ? 300 : 1000,
      unitsPerShipment: a.cost > 8 ? 600 : 1500, manufacturingDays: v.freight === "AIR" ? 18 : 25, prepCostPerUnit: 0.25,
      ...(v.freight === "SEA" ? { freight: SEA() } : v.freight === "AIR" ? { freight: AIR } : { ddpTransitDays: 38 }),
    },
    primaryMarketplace: "AMAZON_US",
    markets: v.markets.map((mp) => market(a, mp, priceUs)),
    signals: {
      monthlyUnits: a.monthlyUnits, bsr90dAvg: Math.round(90000 / Math.sqrt(a.monthlyUnits)), bsr365dAvg: Math.round((90000 / Math.sqrt(a.monthlyUnits)) * (1 + a.tiktok / 2)),
      monthlySales12m: sales12m(a), tiktokTrendGrowth30d: a.tiktok, competitors: competitors(a),
      keywords: [
        { keyword: a.kw, searchVolume: a.volume, cpc: a.cpc },
        { keyword: `best ${a.kw}`, searchVolume: Math.round(a.volume * 0.18), cpc: r2(a.cpc * 1.15) },
        { keyword: `${a.kw} for gift`, searchVolume: Math.round(a.volume * 0.07), cpc: r2(a.cpc * 0.8) },
      ],
      ppcConversionRate: r2(0.08 + a.demo * 0.01),
    },
    social: { avgEngagementRate: a.engagement, demoability3s: a.demo },
    ...(a.defect ? { reviews: { defectClusters: [{ theme: a.defect[0], shareOfNegativeReviews: a.defect[1], solvable: a.defect[2], fixCostPerUnit: a.defect[3] }] } } : {}),
    legal: { patentRisk: a.patent ?? "LOW", trademarkConflict: false, gatedCategory: false },
    fx: SANDBOX_FX,
  });
}

const broken = [
  // unknown marketplace · missing weight · DDP without transit days
  "blk-broken-marketplace,Broken: unknown marketplace,Test,10,10,10,0.2,,2,USD,FOB,CN,500,1000,20,0.2,SEA_LCL,120,USD,30,1200,0.004,,AMAZON_US,300,5000,6000,,,,,,,,,NONE,no,no,,0.92,0.79,7.2,AMAZON_MX,19.99,0.034,0.25,0.05,0.5,2,,,,,,,,",
  "blk-broken-weight,Broken: no weight,Test,10,10,10,,,2,USD,FOB,CN,500,1000,20,0.2,SEA_LCL,120,USD,30,1200,0.004,,AMAZON_US,300,5000,6000,,,,,,,,,NONE,no,no,,0.92,0.79,7.2,AMAZON_US,19.99,0.034,0.25,0.05,0.5,2,,,,,,,,",
  "blk-broken-ddp,Broken: DDP without transit,Test,10,10,10,0.2,,2,USD,DDP,CN,500,1000,20,0.2,,,,,,,,AMAZON_US,300,5000,6000,,,,,,,,,NONE,no,no,,0.92,0.79,7.2,AMAZON_US,19.99,0.034,0.25,0.05,0.5,2,,,,,,,,",
];
const out = fileURLToPath(new URL("../fixtures/bulk/", import.meta.url));
mkdirSync(out, { recursive: true });
writeFileSync(out + "candidatos-sandbox.csv", candidatesToBulkCsv(candidates) + broken.join("\n") + "\n");
console.log(`${candidates.length} candidatos + ${broken.length} filas rotas → fixtures/bulk/candidatos-sandbox.csv`);
