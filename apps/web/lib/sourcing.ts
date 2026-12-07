import { DEFAULT_POLICY } from "@evolvix/gatekeeper";
import { buildSourcingBoard, factoryLeads, type FactoryOffer, type QuoteInput } from "@evolvix/intelligence";
import { getRepos } from "@/lib/niche";

/** Products with an evaluation (they have a candidate to cost quotes against), most advanced first. */
async function evaluatedProducts() {
  const products = await getRepos().jarvisData.pipeline();
  return products.filter((p) => p.latest && p.stage !== "ARCHIVED").map((p) => ({
    productId: p.productId, name: p.name, stage: p.stage, evaluationId: p.latest!.evaluationId, verdict: p.latest!.verdict, score: p.latest!.totalScore,
  }));
}

/**
 * Pantalla 3 · Sourcing & Factory Intelligence: the selected product's quotes (the candidate's own + the
 * pasted ones) costed in every marketplace by the Gatekeeper, its FDA/CE requirements, and the factories
 * of the swarm's latest Alibaba/1688 radar.
 */
export async function sourcingView(productId: string | undefined, missionId: string | undefined) {
  const repos = getRepos();
  const products = await evaluatedProducts();
  const quoteCounts = new Map(await Promise.all(products.map(async (p) => [p.productId, (await repos.datasets.active(p.productId)).quotes.length] as const)));
  // most quotes first (ties: Gatekeeper score) — the default selection is the product with the most to compare
  products.sort((a, b) => (quoteCounts.get(b.productId) ?? 0) - (quoteCounts.get(a.productId) ?? 0) || b.score - a.score);
  const selected = products.find((p) => p.productId === productId) ?? products[0] ?? null;
  let board = null;
  if (selected) {
    const ctx = await repos.jarvisData.agentContext(selected.evaluationId, new Date());
    if (ctx?.candidate) board = buildSourcingBoard(ctx.candidate, (ctx.quotes ?? []) as QuoteInput[], DEFAULT_POLICY);
  }
  const factory = await repos.swarm.latestReport("FACTORY", missionId);
  const leads = factory ? factoryLeads(factory.report.items as FactoryOffer[]) : [];
  return {
    products: products.map((p) => ({ ...p, quotes: quoteCounts.get(p.productId) ?? 0 })),
    selected, board,
    factories: factory ? { mission: { id: factory.mission.id, query: factory.mission.query, createdAt: factory.mission.createdAt.toISOString(), mode: factory.mission.mode }, leads } : null,
  };
}
