/**
 * Mejora 3 · Automatic review mining of competitors (metric M08) over the database.
 *
 * For a product whose last evaluation has no review data (M08 = INSUFFICIENT_DATA):
 * 1. the top competitors by monthly revenue of its evaluation (Xray) with an ASIN;
 * 2. their reviews from the scraper (Apify, data contract; SANDBOX = recorded batches) — a failing ASIN is skipped with its reason;
 * 3. stored as the product's COMPETITOR_REVIEWS dataset (the agents and Jarvis reuse it);
 * 4. classified with the agents' lexicon (`analyzeReviews`, 1–3★) → defect clusters;
 * 5. with enough reviews, a new Gatekeeper evaluation with those clusters (`triggeredBy: reviews:<origin>`, never moves the stage).
 * Never invents: without enough reviews nothing is evaluated and the reason is returned.
 */
import { AGENT_POLICY, tools, type ReviewInput } from "@evolvix/agents";
import { evaluateCandidate, type CandidateInput } from "@evolvix/gatekeeper";
import { createReviewSource, INTEL_POLICY, type IntelPolicy, type ReviewSource } from "@evolvix/intelligence";
import { AUTOPILOT_POLICY } from "@evolvix/ops";
import type { PrismaClient } from "@prisma/client";
import { getPrisma } from "./client.js";
import { DatasetsRepo } from "./datasets.js";
import { EvaluationsRepo } from "./evaluations.js";
import { activeGatekeeperPolicy } from "./learning.js";

type Env = Record<string, string | undefined>;

export interface ReviewMiningResult {
  productId: string;
  status: "EVALUATED" | "INSUFFICIENT" | "NO_COMPETITORS" | "FAILED";
  asins: string[];
  fetched: number;
  negatives: number;
  failures: Array<{ asin: string; error: string }>;
  defects: Array<{ theme: string; share: number }>;
  datasetId: string | null;
  evaluationId: string | null;
  verdict: string | null;
  score: number | null;
  detail: string;
}

const short = (e: unknown) => (e instanceof Error ? e.message : String(e)).split("\n")[0]!.slice(0, 160);

/** Amazon country of the competitors' marketplace (the primary one if it is Amazon, else the first Amazon market). */
export function reviewCountry(input: CandidateInput): string | null {
  const ids = [input.primaryMarketplace, ...input.markets.map((m) => m.marketplace)];
  const amazon = ids.find((id) => id.startsWith("AMAZON_"));
  return amazon ? amazon.slice("AMAZON_".length) : null;
}

export function competitorAsins(input: CandidateInput, n: number): string[] {
  return [...input.signals.competitors].filter((c) => typeof c.asin === "string" && c.asin.length > 0)
    .sort((a, b) => b.monthlyRevenue - a.monthlyRevenue).slice(0, n).map((c) => c.asin!);
}

export function createReviewMiningRuntime(opts: { db?: PrismaClient; env?: Env; clock?: () => Date; source?: ReviewSource; policy?: IntelPolicy } = {}) {
  const db = opts.db ?? getPrisma();
  const env = opts.env ?? process.env;
  const clock = opts.clock ?? (() => new Date());
  const policy = opts.policy ?? INTEL_POLICY;
  const source = opts.source ?? createReviewSource(env, { clock, policy });
  const datasets = new DatasetsRepo(db);
  const evaluations = new EvaluationsRepo(db);

  /** Active products whose latest evaluation lacks review data but names competitor ASINs (best score first). */
  async function candidates(limit = 20): Promise<Array<{ productId: string; name: string; evaluationId: string }>> {
    const products = await db.product.findMany({
      where: { stage: { in: [...AUTOPILOT_POLICY.activeStages] as never } },
      select: { id: true, name: true, evaluations: { orderBy: [{ evaluatedAt: "desc" }, { id: "desc" }], take: 1, select: { id: true, input: true, totalScore: true } } },
    });
    return products.flatMap((p) => {
      const e = p.evaluations[0];
      const input = e?.input as unknown as CandidateInput | null;
      if (!e || !input || input.reviews || !reviewCountry(input) || competitorAsins(input, 1).length === 0) return [];
      return [{ productId: p.id, name: p.name, evaluationId: e.id, score: Number(e.totalScore) }];
    }).sort((a, b) => b.score - a.score || a.productId.localeCompare(b.productId)).slice(0, limit)
      .map(({ productId, name, evaluationId }) => ({ productId, name, evaluationId }));
  }

  async function mine(productId: string, origin: string): Promise<ReviewMiningResult> {
    const base = { productId, asins: [] as string[], fetched: 0, negatives: 0, failures: [] as ReviewMiningResult["failures"], defects: [] as ReviewMiningResult["defects"], datasetId: null, evaluationId: null, verdict: null, score: null };
    const last = await db.gatekeeperEvaluation.findFirst({ where: { productId }, orderBy: [{ evaluatedAt: "desc" }, { id: "desc" }], select: { input: true } });
    const input = last?.input as unknown as CandidateInput | undefined;
    const country = input ? reviewCountry(input) : null;
    const asins = input ? competitorAsins(input, policy.reviews.competitors) : [];
    if (!input || !country || asins.length === 0) return { ...base, status: "NO_COMPETITORS", detail: "La evaluación no tiene competidores de Amazon con ASIN (sube el Xray del nicho)." };
    if (source.unconfigured) return { ...base, asins, status: "FAILED", detail: `Reseñas sin configurar: ${source.unconfigured}.` };

    const reviews: ReviewInput[] = [];
    const failures: ReviewMiningResult["failures"] = [];
    for (const asin of asins) {
      try {
        const r = await source.fetch(asin, country);
        reviews.push(...r.reviews.map((x) => ({ rating: x.rating, text: x.text, ...(x.title ? { title: x.title } : {}) })));
      } catch (e) { failures.push({ asin, error: short(e) }); }
    }
    const datasetId = reviews.length ? (await datasets.save(productId, "COMPETITOR_REVIEWS", reviews)).id : null;
    const mined = tools.analyzeReviews(reviews, AGENT_POLICY);
    const common = { ...base, asins, fetched: reviews.length, negatives: mined.negativeReviews, failures, datasetId, defects: mined.defectClusters.map((d) => ({ theme: d.theme, share: d.shareOfNegativeReviews })) };
    if (reviews.length < policy.reviews.minReviews) {
      return { ...common, status: failures.length === asins.length ? "FAILED" : "INSUFFICIENT", detail: `${reviews.length} reseña(s) de ${asins.length} competidor(es): hacen falta ${policy.reviews.minReviews} para clasificar defectos.${failures.length ? ` Fallos: ${failures.map((f) => `${f.asin} (${f.error})`).join("; ")}` : ""}` };
    }
    const gatekeeper = (await activeGatekeeperPolicy(db)).policy;
    const next: CandidateInput = { ...input, reviews: { defectClusters: mined.defectClusters } };
    const result = evaluateCandidate(next, { evaluatedAt: clock(), policy: gatekeeper });
    const saved = await evaluations.save({ input: next, result, productId, triggeredBy: `reviews:${origin}`, keepStage: true });
    const m08 = result.metrics.find((m) => m.id === "M08_DIFFERENTIATION");
    return {
      ...common, status: "EVALUATED", evaluationId: saved.id, verdict: result.verdict, score: result.totalScore,
      detail: `${reviews.length} reseñas de ${asins.length - failures.length}/${asins.length} competidores (${mined.negativeReviews} de 1-3★) → ${mined.defectClusters.length} defecto(s); M08 ${m08 ? m08.score.toFixed(2) : "—"} · ${result.verdict} ${result.totalScore.toFixed(1)}/100.`,
    };
  }

  return { candidates, mine, mode: source.mode, unconfigured: source.unconfigured };
}
export type ReviewMiningRuntime = ReturnType<typeof createReviewMiningRuntime>;
