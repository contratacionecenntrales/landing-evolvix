/**
 * Mejora 3 · Review mining of competitors (metric M08) without pasting reviews.
 *
 * An Apify actor (APIFY_AMAZON_REVIEWS_ACTOR, input template APIFY_AMAZON_REVIEWS_INPUT with {{asin}}, {{country}},
 * {{maxItems}}) returns the reviews of a competitor ASIN. Each batch must meet the AMAZON_REVIEWS data contract (stars and
 * text in ≥ 95 % of the items): an actor that renames a field fails with the reason instead of feeding M08 empty reviews.
 * SANDBOX replays recorded batches (fixtures/reviews.json) through the same client and normaliser.
 * The classification of the reviews into defects is the agents' lexicon (`analyzeReviews`): this module only fetches.
 */
import {
  fetchTransport, MARKETPLACES_POLICY, realSleep, ReplayTransport, withRetry,
  type Clock, type Recording, type Transport,
} from "@evolvix/marketplaces";
import reviewsFixture from "../fixtures/reviews.json";
import { enforceContract, type ContractCheck } from "./connectors/contracts.js";
import { ApifyClient } from "./connectors/providers/apify.js";
import { pick } from "./connectors/trace.js";
import { INTEL_POLICY, type IntelPolicy } from "./policy.js";

type Env = Record<string, string | undefined>;
type Obj = Record<string, unknown>;

export const REVIEW_RECORDINGS: Recording[] = reviewsFixture.recordings as Recording[];
export const SANDBOX_REVIEWS_ACTOR = "sandbox~amazon-reviews";

export interface ScrapedReview { asin: string; rating: number; title?: string; text: string; date?: string }

/** «1.0 out of 5 stars», «4,0 de 5 estrellas», 2 → 1..5 (null when it is not a star rating). */
export function starRating(v: unknown): number | null {
  const m = typeof v === "number" ? [String(v)] : typeof v === "string" ? v.match(/\d+(?:[.,]\d+)?/) : null;
  if (!m) return null;
  const n = Number((m[0] ?? "").replace(",", "."));
  return Number.isFinite(n) && n >= 1 && n <= 5 ? Math.round(n) : null;
}

/** Tolerant normaliser (aliases = the contract's): rows without stars or text are dropped. */
export function normalizeReviews(raw: Obj[], asin: string): ScrapedReview[] {
  const out: ScrapedReview[] = [];
  for (const o of raw) {
    const rating = starRating(pick(o, ["ratingScore", "rating", "stars", "reviewRating", "score"]));
    const text = pick(o, ["reviewDescription", "reviewText", "text", "body", "content", "review"]);
    if (rating === null || typeof text !== "string" || !text.trim()) continue;
    const own = pick(o, ["productAsin", "asin", "product_asin", "originalAsin"]);
    if (typeof own === "string" && own && own !== asin) continue; // another product's review (variants of the actor)
    const title = pick(o, ["reviewTitle", "title", "headline"]);
    const date = pick(o, ["date", "reviewDate", "review_date", "reviewedIn"]);
    out.push({ asin, rating, text: text.trim(), ...(typeof title === "string" ? { title } : {}), ...(typeof date === "string" ? { date } : {}) });
  }
  return out;
}

export function reviewsInput(template: string | undefined, vars: { asin: string; country: string; maxItems: number }): Obj {
  if (!template) return { asins: [vars.asin], country: vars.country, maxReviews: vars.maxItems, filterByRatings: ["oneStar", "twoStar", "threeStar", "fourStar", "fiveStar"] };
  return JSON.parse(template.replaceAll("{{asin}}", vars.asin).replaceAll("{{country}}", vars.country)
    .replaceAll('"{{maxItems}}"', String(vars.maxItems)).replaceAll("{{maxItems}}", String(vars.maxItems))) as Obj;
}

export interface ReviewSource {
  mode: "LIVE" | "SANDBOX";
  /** Why it cannot run (LIVE without token or actor); null when ready. */
  unconfigured: string | null;
  fetch(asin: string, country: string): Promise<{ reviews: ScrapedReview[]; contract: ContractCheck }>;
}

export class ReviewSourceNotConfiguredError extends Error {
  constructor(reason: string) { super(`Reseñas de Amazon sin configurar: ${reason}`); this.name = "ReviewSourceNotConfiguredError"; }
}

export function createReviewSource(env: Env, opts: { clock: Clock; transport?: Transport; recordings?: Recording[]; policy?: IntelPolicy }): ReviewSource {
  const policy = opts.policy ?? INTEL_POLICY;
  const maxItems = policy.reviews.maxPerAsin;
  const sandbox = env.EVOLVIX_MODE !== "LIVE";
  const transport = sandbox
    ? new ReplayTransport(opts.recordings ?? REVIEW_RECORDINGS, opts.clock).transport
    : opts.transport ?? withRetry(fetchTransport(), { ...MARKETPLACES_POLICY.http, sleep: realSleep });
  const actor = sandbox ? SANDBOX_REVIEWS_ACTOR : env.APIFY_AMAZON_REVIEWS_ACTOR;
  const token = sandbox ? "sandbox" : env.APIFY_TOKEN;
  const unconfigured = !token ? "falta APIFY_TOKEN" : !actor ? "falta APIFY_AMAZON_REVIEWS_ACTOR" : null;
  const template = sandbox ? undefined : env.APIFY_AMAZON_REVIEWS_INPUT;
  return {
    mode: sandbox ? "SANDBOX" : "LIVE",
    unconfigured,
    async fetch(asin, country) {
      if (unconfigured) throw new ReviewSourceNotConfiguredError(unconfigured);
      const raw = await new ApifyClient(token!, transport).run(actor!, reviewsInput(template, { asin, country, maxItems }));
      const contract = enforceContract("AMAZON_REVIEWS", raw, policy);
      return { reviews: normalizeReviews(raw, asin), contract };
    },
  };
}
