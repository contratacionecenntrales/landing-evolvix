import { SILICONE_CONTAINERS, type CandidateInput } from "@evolvix/gatekeeper";
import { SandboxHelium10Client } from "@evolvix/connectors";
import type { AgentContext, ReviewInput, SupplierQuoteInput } from "../context.js";
import { keywordInsightsFromRows } from "../context.js";

/**
 * SANDBOX data for the collapsible silicone containers niche: competitor reviews (as exported from
 * Helium 10 Review Insights / copied from the listing) and three supplier quotes. Fixed, versioned,
 * realistic — never random.
 */
export const SILICONE_REVIEWS: ReviewInput[] = [
  { rating: 1, text: "The lids leak every time I put soup in them. Ruined my work bag." },
  { rating: 2, text: "Great idea but the seal is not airtight, sauce spilled in the fridge." },
  { rating: 1, text: "Cracked along the fold after a month in the dishwasher." },
  { rating: 2, text: "Smells like plastic/silicone even after washing three times. Food tastes weird." },
  { rating: 3, text: "Collapsing them is fine but popping them back up takes some effort." },
  { rating: 1, text: "Lid clasp broke off on the second use. Cheap plastic latch." },
  { rating: 2, text: "Smaller than pictured, the large one barely fits a sandwich." },
  { rating: 3, text: "Good containers, but the lids leak if you lay them on their side." },
  { rating: 1, text: "Arrived with a missing lid and one container damaged." },
  { rating: 2, text: "Warped in the microwave even though it says microwave safe." },
  { rating: 3, text: "Stains from tomato sauce never come off. Otherwise ok." },
  { rating: 2, text: "The silicone tore near the rim after a few weeks." },
  { rating: 1, text: "Leaked all over my car. Not leak proof at all." },
  { rating: 3, text: "Handy for camping, but the lid is hard to close." },
  { rating: 2, text: "Strong odor out of the box, had to bake them to get rid of the smell." },
  { rating: 1, text: "It melted a bit in the dishwasher bottom rack." },
  { rating: 4, text: "Saves a lot of space in my drawers, lids fit well." },
  { rating: 5, text: "Perfect for meal prep, collapsible and easy to clean." },
  { rating: 5, text: "Love these, I take them hiking and they fold flat." },
  { rating: 4, text: "Sturdy and microwave safe, only wish the lids were easier to open." },
  { rating: 5, text: "Exactly what I needed for my small kitchen." },
  { rating: 4, text: "Good quality silicone, no smell in my set." },
  { rating: 5, text: "Kids lunches fit perfectly, no leaks so far." },
  { rating: 5, text: "Great value for a 4 pack." },
  { rating: 4, text: "They collapse nicely, the biggest one is a bit wobbly." },
  { rating: 5, text: "Use them daily for work lunches. Recommend." },
  { rating: 3, text: "Fine for dry snacks; I would not trust the seal with liquids." },
  { rating: 2, text: "One of the containers cracked when I dropped it." },
];

export const SILICONE_QUOTES: SupplierQuoteInput[] = [
  { supplier: "Ningbo HomeWare Co.", unitCost: 3.1, incoterm: "FOB", moq: 1000, manufacturingDays: 20, notes: "Proveedor actual del candidato; LFGB disponible." },
  { supplier: "Shenzhen SiliTech", unitCost: 2.85, incoterm: "FOB", moq: 3000, manufacturingDays: 28, notes: "Junta de silicona reforzada en tapa; FDA 21 CFR 177.2600." },
  { supplier: "Xiamen PackPro (DDP)", unitCost: 4.95, incoterm: "DDP", moq: 1500, manufacturingDays: 18, ddpTransitDays: 32, ddpRegion: "US", notes: "DDP Amazon US, incluye aranceles." },
];

/** Full SANDBOX context for an agent task on a candidate (silicone containers by default). */
export async function sandboxContext(asOf: string, candidate: CandidateInput = SILICONE_CONTAINERS): Promise<AgentContext> {
  const h10 = new SandboxHelium10Client();
  const [cerebro, magnet] = await Promise.all([h10.fetchReport("CEREBRO"), h10.fetchReport("MAGNET")]);
  return {
    asOf, candidate,
    keywords: keywordInsightsFromRows(cerebro.rows, magnet.rows),
    reviews: SILICONE_REVIEWS,
    quotes: SILICONE_QUOTES,
  };
}
