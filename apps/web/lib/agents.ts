import "server-only";
import {
  AgentRuntime, createLlmProvider, keywordInsightsFromRows, monotonicClock, parseQuoteLines, parseReviewLines,
  SILICONE_QUOTES, SILICONE_REVIEWS, type AgentContext, type DepartmentAgent,
} from "@evolvix/agents";
import { getRepos } from "./niche";

/** Agent runtime bound to the DB trace store and the configured LLM (LIVE or SANDBOX). */
export function getRuntime() {
  return new AgentRuntime({
    llm: createLlmProvider(process.env),
    store: getRepos().agentRuns,
    clock: monotonicClock(() => new Date()),
  });
}

export const isSandboxProject = (name: string | undefined) => Boolean(name && /sandbox/i.test(name));

/** Reviews / quotes in the line formats of the launcher form. */
export const reviewsToLines = (rs: typeof SILICONE_REVIEWS) => rs.map((r) => `${r.rating}; ${r.text}`).join("\n");
export const quotesToLines = (qs: typeof SILICONE_QUOTES) =>
  qs.map((q) => [q.supplier, q.unitCost, q.incoterm, q.moq, q.manufacturingDays, q.ddpTransitDays].filter((x) => x !== undefined).join("; ")).join("\n");

export function launcherDefaults(projectName: string | undefined) {
  return isSandboxProject(projectName)
    ? { reviews: reviewsToLines(SILICONE_REVIEWS), quotes: quotesToLines(SILICONE_QUOTES) }
    : { reviews: "", quotes: "" };
}

export type ContextBuild = { ok: true; context: AgentContext } | { ok: false; errors: string[] };

/** Task context from a stored evaluation: its candidate snapshot + the niche's keywords + pasted data. */
export async function contextFromEvaluation(evaluationId: string, reviewsText: string, quotesText: string, asOf: Date): Promise<ContextBuild> {
  const { evaluations, imports } = getRepos();
  const e = await evaluations.get(evaluationId);
  if (!e) return { ok: false, errors: ["Evaluación no encontrada."] };
  const reviews = parseReviewLines(reviewsText);
  const quotes = parseQuoteLines(quotesText);
  const errors = [...reviews.errors, ...quotes.errors];
  if (errors.length) return { ok: false, errors };
  const projectId = e.product.projectId ?? undefined;
  const rows = projectId ? await imports.activeRows(projectId) : {};
  const keywords = keywordInsightsFromRows(rows.CEREBRO ?? [], rows.MAGNET ?? []);
  return {
    ok: true,
    context: {
      asOf: asOf.toISOString(),
      candidate: e.input,
      ...(keywords.length ? { keywords } : {}),
      ...(reviews.reviews.length ? { reviews: reviews.reviews } : {}),
      ...(quotes.quotes.length ? { quotes: quotes.quotes } : {}),
      ...(projectId ? { projectId } : {}),
      productId: e.productId,
      evaluationId: e.id,
    },
  };
}

export async function runAgentOnEvaluation(agent: DepartmentAgent, objective: string, evaluationId: string, reviewsText: string, quotesText: string) {
  const built = await contextFromEvaluation(evaluationId, reviewsText, quotesText, new Date());
  if (!built.ok) return built;
  const result = await getRuntime().run({ agent, objective, context: built.context });
  return { ok: true as const, result };
}
