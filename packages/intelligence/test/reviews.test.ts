import { describe, expect, it } from "vitest";
import { createReviewSource, DataContractError, normalizeReviews, reviewsInput, starRating, ReviewSourceNotConfiguredError, REVIEW_RECORDINGS } from "../src/index.js";

const clock = () => new Date("2026-12-09T08:00:00.000Z");

describe("mejora 3 · reseñas de la competencia (Apify)", () => {
  it("reads star ratings in the formats actors use", () => {
    expect(starRating("1.0 out of 5 stars")).toBe(1);
    expect(starRating("4,0 de 5 estrellas")).toBe(4);
    expect(starRating(3)).toBe(3);
    expect(starRating("great")).toBeNull();
    expect(starRating(9)).toBeNull();
  });

  it("normalises with aliases, drops rows without stars or text and other products' reviews", () => {
    const raw = [
      { asin: "A1", rating: "2.0 out of 5 stars", reviewText: "The lid leaks", title: "Leaks" },
      { asin: "A1", rating: 5 }, // no text
      { productAsin: "OTHER", ratingScore: 1, reviewDescription: "Broke" },
      { stars: 1, body: "Cracked in a week" }, // no asin → belongs to the requested one
    ];
    expect(normalizeReviews(raw, "A1")).toEqual([
      { asin: "A1", rating: 2, text: "The lid leaks", title: "Leaks" },
      { asin: "A1", rating: 1, text: "Cracked in a week" },
    ]);
  });

  it("fills the input template (or the default shape)", () => {
    expect(reviewsInput(undefined, { asin: "A1", country: "US", maxItems: 100 })).toMatchObject({ asins: ["A1"], country: "US", maxReviews: 100 });
    expect(reviewsInput('{"productUrls":[{"url":"https://www.amazon.com/dp/{{asin}}"}],"maxReviews":"{{maxItems}}"}', { asin: "A1", country: "US", maxItems: 50 }))
      .toEqual({ productUrls: [{ url: "https://www.amazon.com/dp/A1" }], maxReviews: 50 });
  });

  it("SANDBOX replays recorded batches through the real client; an ASIN without a recording fails, never invents", async () => {
    const src = createReviewSource({}, { clock });
    expect(src).toMatchObject({ mode: "SANDBOX", unconfigured: null });
    const { reviews, contract } = await src.fetch("B0B1R8TQ2N", "US");
    expect(contract.ok).toBe(true);
    expect(reviews.length).toBe(22);
    expect(reviews.filter((r) => r.rating <= 3).length).toBe(16);
    await expect(src.fetch("B0NOTRECORD", "US")).rejects.toThrow();
    // every recording meets the contract
    for (const r of REVIEW_RECORDINGS) expect((await src.fetch(/"asins":\["([^"]+)"/.exec(r.bodyIncludes!)![1]!, "US")).contract.ok).toBe(true);
  });

  it("LIVE without token or actor is «sin configurar»; a renamed field breaks the contract", async () => {
    const live = createReviewSource({ EVOLVIX_MODE: "LIVE", APIFY_TOKEN: "t" }, { clock });
    expect(live.unconfigured).toMatch(/APIFY_AMAZON_REVIEWS_ACTOR/);
    await expect(live.fetch("A1", "US")).rejects.toBeInstanceOf(ReviewSourceNotConfiguredError);
    const transport = async () => ({ status: 200, headers: {}, body: JSON.stringify([{ asin: "A1", rating: 1, comment: "renamed text field" }]) });
    const renamed = createReviewSource({ EVOLVIX_MODE: "LIVE", APIFY_TOKEN: "t", APIFY_AMAZON_REVIEWS_ACTOR: "x~reviews" }, { clock, transport });
    await expect(renamed.fetch("A1", "US")).rejects.toBeInstanceOf(DataContractError);
  });
});
