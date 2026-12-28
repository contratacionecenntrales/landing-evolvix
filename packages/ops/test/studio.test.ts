import { describe, expect, it } from "vitest";
import { DEFAULT_POLICY, SILICONE_CONTAINERS } from "@evolvix/gatekeeper";
import { planProject, type DirectorCandidate } from "../src/director.js";
import { creativeStudio, STUDIO_POLICY } from "../src/studio.js";

const cand: DirectorCandidate = {
  productId: "p1", name: "Contenedores", category: SILICONE_CONTAINERS.product.category, stage: "REVIEW",
  input: { ...SILICONE_CONTAINERS, sourcing: { ...SILICONE_CONTAINERS.sourcing, moq: 500 } }, totalScore: 80, verdict: "PASS", robustness: 0.9,
  priceCushion: 0.2, costCushion: 0.3, weakestMetric: null, duplicate: false, topGate: null,
};
const plan = planProject(cand, { date: "2026-12-12", budget: { productEur: 6000, ppcCapEur: null, includeLaunchExtras: true }, receivingDays: DEFAULT_POLICY.leadTime.receivingDays, candidates: [cand] });

describe("creative studio (Head of Marketing + Head of Design)", () => {
  const s = creativeStudio({ candidate: cand.input, plan, brand: { codename: "EVX-HOGA", status: "OBSERVACION" } });

  it("positions on the competitors' fixable defects and never promises the unfixable one", () => {
    // Tapas que gotean 32 % (fixable) and Olor a silicona 12 % (fixable) → promises; Grietas 15 % has no fix → pending.
    expect(s.marketing.promises.map((p) => p.promise)).toEqual(["Leak-proof lids", "No silicone smell"]);
    expect(s.marketing.listing.pending.join(" ")).toMatch(/Grietas tras lavavajillas.*no se promete/);
    expect(s.marketing.listing.bullets.join(" ")).not.toMatch(/Dishwasher safe/i);
  });

  it("writes the listing with the keywords that sell, inside Amazon's limits", () => {
    // by volume: collapsible food containers 18 200, silicone food storage containers 14 900 → title
    expect(s.marketing.keywords.title).toEqual(["collapsible food containers", "silicone food storage containers"]);
    expect(s.marketing.listing.title.length).toBeLessThanOrEqual(STUDIO_POLICY.listing.titleMaxChars);
    expect(s.marketing.listing.title.startsWith("EVX-HOGA ")).toBe(true);
    expect(s.marketing.listing.bullets).toHaveLength(5);
    expect(s.marketing.listing.bullets.every((b) => b.length <= STUDIO_POLICY.listing.bulletMaxChars)).toBe(true);
    expect(new TextEncoder().encode(s.marketing.keywords.backend).length).toBeLessThanOrEqual(STUDIO_POLICY.listing.backendMaxBytes);
    // backend words are not in the title or bullet keywords
    expect(s.marketing.keywords.backend.split(" ")).toContain("camping");
    expect(s.marketing.keywords.totalVolume).toBe(18200 + 14900 + 6100 + 4300 + 2200);
  });

  it("a food-contact product gets no safety claim without the certificate; with it, the claim and the seal appear", () => {
    expect(s.marketing.listing.pending.join(" ")).toMatch(/contacto con alimentos/);
    expect(s.design.gallery[6]!.title).toBe("Cuidados y garantía");
    const certified = { ...cand.input, legal: { ...cand.input.legal, certificationStatus: { US_FDA_FOOD_CONTACT: "OBTAINED" as const } } };
    const c2 = creativeStudio({ candidate: certified, plan, brand: null });
    expect(c2.marketing.listing.bullets.join(" ")).toMatch(/FDA 21 CFR/);
    expect(c2.design.gallery[6]!.title).toBe("Certificados y cuidados");
    expect(c2.design.identity.brand).toBe("[MARCA]");
    expect(c2.departments.find((d) => d.key === "DESIGN")!.status).toBe("ATENCION");
  });

  it("design uses the real measures, Amazon's main-image rules and the sector palette", () => {
    // 20 × 15 × 8 cm → 7.9 × 5.9 × 3.1 in; box +1 cm per side → 21 × 16 × 9 cm
    expect(s.design.gallery[2]!.brief).toContain("20 × 15 × 8 cm (7.9 × 5.9 × 3.1 in)");
    expect(s.design.gallery[0]!.specs).toMatch(/RGB 255,255,255/);
    expect(s.design.gallery).toHaveLength(7);
    expect(s.design.packaging.boxCm).toEqual({ l: 21, w: 16, h: 9 });
    expect(s.design.identity.palette.primary).toBe(STUDIO_POLICY.palettes["Home & Kitchen"]!.primary);
    expect(s.design.packaging.brief.join(" ")).toMatch(/Made in China/);
    expect(s.design.video.hook).toMatch(/Leak-proof lids/); // demoability 5 → the proof is the hook
  });

  it("dates every step before the sale from the plan's calendar and leaves to people what people do", () => {
    const launch = plan.timeline.find((t) => t.key === "LAUNCH")!;
    expect(s.steps.at(-1)).toMatchObject({ date: launch.date, owner: "CEO" });
    expect(s.steps.every((x) => x.day <= launch.day)).toBe(true);
    expect(s.steps.map((x) => x.day)).toEqual([...s.steps.map((x) => x.day)].sort((a, b) => a - b));
    expect(s.steps.some((x) => x.owner === "PERSONA")).toBe(true);
    expect(s.marketing.channels[0]!.plan).toContain(`$${plan.ppc.launchDailyBudget.toFixed(2)}/día`);
    expect(s.departments.map((d) => d.headKey)).toEqual(["HEAD_MARKETING", "HEAD_DESIGN"]);
    expect(s.departments.flatMap((d) => d.agents)).toHaveLength(6);
  });

  it("is deterministic", () => {
    expect(creativeStudio({ candidate: cand.input, plan, brand: { codename: "EVX-HOGA", status: "OBSERVACION" } })).toEqual(s);
  });
});
