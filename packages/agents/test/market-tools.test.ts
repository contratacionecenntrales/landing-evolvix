import { evaluateCandidate, SILICONE_CONTAINERS } from "@evolvix/gatekeeper";
import { describe, expect, it } from "vitest";
import { AGENT_POLICY, assertValidAgentPolicy, runTool, tools, type KeywordInsight } from "../src/index.js";
import { AS_OF, bareEnv, silEnv } from "./helpers.js";

const { analyzeReviews, scoreKeywords, backendTerms, lintListing, gatekeeperTool, complianceTool, keywordsTool, ppcTool } = tools;

describe("agent policy", () => {
  it("is internally consistent", () => {
    expect(() => assertValidAgentPolicy(AGENT_POLICY)).not.toThrow();
  });
});

describe("analyze_reviews", () => {
  const reviews = [
    { rating: 1, text: "The lid leaks everywhere" },          // LEAK + LID
    { rating: 2, text: "Gotea por la tapa" },                  // LEAK + LID (es)
    { rating: 2, text: "It cracked after a week" },            // DURABILITY
    { rating: 1, text: "Burned my hand, gets very hot" },      // SAFETY
    { rating: 3, text: "Meh, not my style" },                  // unclassified
    { rating: 5, text: "Love it, no leaks" },                  // positive: ignored
  ];
  const out = analyzeReviews(reviews, AGENT_POLICY);

  it("counts themes over negative reviews only", () => {
    expect(out.totalReviews).toBe(6);
    expect(out.negativeReviews).toBe(5);
    expect(out.negativeShare).toBe(0.8333); // 5 / 6
    expect(out.unclassifiedNegatives).toBe(1);
    const leak = out.clusters.find((c) => c.theme === "LEAK")!;
    expect(leak.mentions).toBe(2);
    expect(leak.shareOfNegativeReviews).toBe(0.4); // 2 / 5
    expect(leak.avgRating).toBe(1.5);
    expect(leak.quotes).toEqual(["The lid leaks everywhere", "Gotea por la tapa"]);
  });

  it("keeps safety complaints out of Gatekeeper defect clusters and reports them separately", () => {
    expect(out.safetyMentions).toBe(1);
    expect(out.defectClusters.map((d) => d.theme)).not.toContain("Riesgo de seguridad (quemaduras, chispas, toxicidad)");
    expect(out.defectClusters.find((d) => d.theme.startsWith("Fugas"))).toMatchObject({ shareOfNegativeReviews: 0.4, solvable: true, fixCostPerUnit: 0.15 });
  });

  it("matches stems at word start, not inside other words", () => {
    // "unsealed" must not count as SEAL at word start? it does not start with "seal".
    const r = analyzeReviews([{ rating: 1, text: "Unsealed box, arrived late" }], AGENT_POLICY);
    expect(r.clusters.map((c) => c.theme)).toEqual(["MISSING_PARTS"]);
  });
});

describe("find_keywords", () => {
  const kws: KeywordInsight[] = [
    { keyword: "collapsible food containers", searchVolume: 18200, cpc: 0.92, competingProducts: 2000, cpr: 24, sources: ["CEREBRO"] },
    { keyword: "silicone lunch box", searchVolume: 4000, cpc: 0, sources: ["MAGNET"] },
  ];

  it("opportunity = SV / log10(competing + 10); cost per order = CPC / CVR; CPR push = CPR × CPO", () => {
    const [a, b] = scoreKeywords(kws, AGENT_POLICY, 0.12);
    // 18200 / log10(2010) = 18200 / 3.30320 = 5509.81
    expect(a!.opportunity).toBeCloseTo(5509.81, 1);
    expect(a!.costPerOrder).toBe(7.67); // 0.92 / 0.12
    expect(a!.cprLaunchCost).toBe(184); // 24 × 7.6667
    // Unknown competition → 1000: 4000 / log10(1010) = 4000 / 3.00432 = 1331.42; no CPC → no cost per order.
    expect(b!.opportunity).toBeCloseTo(1331.42, 1);
    expect(b!.costPerOrder).toBeNull();
  });

  it("backend terms skip title words and stop words and respect the byte limit", () => {
    const s = backendTerms(["food storage box", "lunch box for kids", "bento"], new Set(["food"]), 20, new Set(["for"]));
    expect(s).toBe("storage box lunch"); // next token "kids" would exceed 20 bytes
  });

  it("tiers and backend on the SANDBOX niche", async () => {
    const out = keywordsTool.run({ limit: 5, minSearchVolume: 0 }, await silEnv());
    expect(out.keywords).toHaveLength(5);
    expect(out.tiers.title[0]).toBe("collapsible food containers");
    expect(out.backendBytes).toBeLessThanOrEqual(249);
    for (const t of out.backendSearchTerms.split(" ")) expect(out.tiers.title.join(" ")).not.toContain(` ${t} `);
  });
});

describe("lint_listing", () => {
  const kws: KeywordInsight[] = [{ keyword: "collapsible food containers", searchVolume: 1000, cpc: 1, sources: ["CEREBRO"] }];

  it("enforces Amazon title rules, claims and backend bytes", () => {
    const out = lintListing({
      marketplace: "AMAZON_US",
      title: "Containers! Containers containers - antibacterial #1",
      bullets: ["Eco-friendly silicone"],
      backendTerms: "x".repeat(250),
    }, kws, AGENT_POLICY);
    expect(out.ok).toBe(false);
    const all = out.errors.join(" | ");
    expect(all).toMatch(/Caracteres no permitidos.*!/);
    expect(all).toMatch(/containers×3/);
    expect(all).toMatch(/antibacterial/);
    expect(all).toMatch(/#1/);
    expect(all).toMatch(/250 bytes > 249/);
    expect(out.warnings.join(" ")).toMatch(/Eco-friendly|eco-friendly/i);
    expect(out.claims.map((c) => c.id).sort()).toEqual(["ECO", "PESTICIDE", "SUPERLATIVE"]);
    expect(out.stats.keywordCoverage).toBe(0); // "collapsible" and "food" missing
  });

  it("a clean Walmart listing passes", () => {
    const out = lintListing({
      marketplace: "WALMART_US",
      title: "Collapsible Food Containers with Lids, Silicone, Set of 4",
      bullets: ["Folds flat", "Microwave safe", "Fits lunch bags"],
    }, kws, AGENT_POLICY);
    expect(out.ok).toBe(true);
    expect(out.warnings).toEqual([]);
    expect(out.stats.keywordCoverage).toBe(1);
  });
});

describe("run_gatekeeper", () => {
  it("base scenario equals a direct Gatekeeper evaluation (same hash, same score)", () => {
    const out = gatekeeperTool.run({}, bareEnv());
    const ref = evaluateCandidate(SILICONE_CONTAINERS, { evaluatedAt: AS_OF });
    expect(out.totalScore).toBe(ref.totalScore);
    expect(out.inputHash).toBe(ref.inputHash);
    expect(out.scenario).toEqual(["base"]);
  });

  it("review-mining scenario replaces declared defects and changes the input hash", async () => {
    const env = await silEnv();
    const base = gatekeeperTool.run({}, env);
    const mined = gatekeeperTool.run({ useReviewAnalysis: true }, env);
    expect(mined.inputHash).not.toBe(base.inputHash);
    expect(mined.scenario).toEqual(["defectos del review mining"]);
    expect(mined.metrics.find((m) => m.id === "M08_DIFFERENTIATION")!.score).not.toBe(base.metrics.find((m) => m.id === "M08_DIFFERENTIATION")!.score);
  });

  it("a low price triggers the unit-economics knockout", () => {
    const out = gatekeeperTool.run({ sellingPrice: 15.99 }, bareEnv());
    expect(out.verdict).toBe("REJECT");
    expect(out.knockouts.some((k) => k.metric === "M03_UNIT_ECONOMICS")).toBe(true);
  });
});

describe("compliance_check", () => {
  it("derives food-contact requirements for every target region", async () => {
    const out = complianceTool.run({}, await silEnv());
    expect(out.regions).toEqual(["US", "EU", "UK"]);
    expect(out.attributes).toEqual(["foodContact"]);
    expect(out.requirements.map((r) => r.code)).toContain("US_FDA_FOOD_CONTACT");
    expect(out.requirements.map((r) => r.code)).toContain("EU_FCM");
    expect(out.blocking).toEqual([]);
    expect(out.safetyComplaints).toBeNull();
  });
});

describe("plan_ppc_launch", () => {
  it("bids at target ACOS and budgets from the weighted cost per order", async () => {
    const out = ppcTool.run({}, await silEnv());
    const price = 24.99, cvr = 0.12;
    expect(out.targetAcos).toBeCloseTo(out.breakEvenAcos * 0.8, 3);
    expect(out.maxBidAtTarget).toBeCloseTo(out.targetAcos * price * cvr, 2);
    const exact = out.campaigns.find((c) => c.type === "EXACT")!;
    for (const k of exact.keywords) {
      expect(k.bid).toBeLessThanOrEqual(out.maxBidAtTarget + 0.005);
      expect(k.estAcos).toBeCloseTo(k.bid / cvr / price, 2); // bid shown rounded to cents
    }
    expect(out.campaigns.reduce((s, c) => s + c.share, 0)).toBeCloseTo(1, 9);
    expect(out.launchBudget).toBeCloseTo(out.dailyBudget * 30, 1);
    expect(out.dailyBudget).toBeCloseTo(out.dailyOrdersTarget * out.costPerOrder, 0);
    expect(out.expectedAcos).toBeLessThan(out.breakEvenAcos);
    // "silicone food storage containers" suggests 1.05 > max bid 0.94 → capped, flagged.
    expect(out.alerts).toEqual([expect.stringMatching(/^1 keyword\(s\) exact con CPC sugerido por encima/)]);
  });

  it("alerts when keyword CPCs make PPC orders unprofitable", () => {
    // CPC 3.20 at 12 % CVR → 26.67 per order on a 24.99 product: ACOS > 100 % even before capping.
    const pricey = [{ keyword: "collapsible food containers", searchVolume: 18200, cpc: 3.2, sources: ["CEREBRO" as const] }];
    const out = ppcTool.run({ targetAcos: 0.9 }, bareEnv({ keywords: pricey }));
    expect(out.expectedAcos).toBeGreaterThan(out.breakEvenAcos);
    expect(out.profitPerPpcOrder).toBeLessThan(0);
    expect(out.alerts.join(" ")).toMatch(/cada venta PPC pierde dinero/);
  });
});

describe("runTool", () => {
  it("returns zod issues as an error the model can act on", () => {
    expect(runTool("plan_ppc_launch", { launchDays: 3 }, bareEnv()).error).toMatch(/Entrada inválida para plan_ppc_launch: launchDays/);
  });
  it("tool errors for missing context data", () => {
    expect(runTool("calculate_unit_economics", {}, bareEnv({ candidate: undefined })).error).toMatch(/No hay candidato/);
    expect(runTool("analyze_reviews", {}, bareEnv()).error).toMatch(/No hay reseñas/);
    expect(runTool("nope", {}, bareEnv()).error).toMatch(/desconocida/);
  });
});
