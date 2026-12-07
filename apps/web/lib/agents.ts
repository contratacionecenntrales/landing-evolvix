import "server-only";
import {
  parseQuoteLines, parseReviewLines,
  SILICONE_QUOTES, SILICONE_REVIEWS, type AgentContext, type DepartmentAgent, type ReviewInput, type SupplierQuoteInput,
} from "@evolvix/agents";
import { createAgentRuntime, type AgentRuntimeHandle } from "@evolvix/db";
import { getRepos } from "./niche";

let dispatch: AgentRuntimeHandle | undefined;

/** Agent runs over Postgres (F9): queued for `pnpm worker` (REDIS_URL) or detached in this process. */
export function getAgentDispatch(): AgentRuntimeHandle {
  dispatch ??= createAgentRuntime({ runner: "web" });
  return dispatch;
}

export const isSandboxProject = (name: string | undefined) => Boolean(name && /sandbox/i.test(name));

/** Reviews / quotes in the line formats of the launcher form. */
export const reviewsToLines = (rs: ReviewInput[]) => rs.map((r) => `${r.rating}; ${r.text}`).join("\n");
export const quotesToLines = (qs: SupplierQuoteInput[]) =>
  qs.map((q) => [q.supplier, q.unitCost, q.incoterm, q.moq, q.manufacturingDays, q.ddpTransitDays].filter((x) => x !== undefined).join("; ")).join("\n");

/** Launcher prefill: the product's active datasets; SANDBOX niches fall back to the fixtures. */
export async function launcherDefaults(productId: string, projectName: string | undefined) {
  const active = await getRepos().datasets.active(productId);
  const sandbox = isSandboxProject(projectName);
  return {
    reviews: active.reviews.length ? reviewsToLines(active.reviews) : sandbox ? reviewsToLines(SILICONE_REVIEWS) : "",
    quotes: active.quotes.length ? quotesToLines(active.quotes) : sandbox ? quotesToLines(SILICONE_QUOTES) : "",
  };
}

export type ContextBuild = { ok: true; context: AgentContext } | { ok: false; errors: string[] };

/**
 * Task context from a stored evaluation (candidate snapshot + niche keywords + active datasets).
 * Pasted reviews/quotes are validated, saved as the product's new active snapshot and used.
 */
export async function contextFromEvaluation(evaluationId: string, reviewsText: string, quotesText: string, asOf: Date): Promise<ContextBuild> {
  const { jarvisData, datasets } = getRepos();
  const reviews = parseReviewLines(reviewsText);
  const quotes = parseQuoteLines(quotesText);
  const errors = [...reviews.errors, ...quotes.errors];
  if (errors.length) return { ok: false, errors };
  const base = await jarvisData.agentContext(evaluationId, asOf);
  if (!base) return { ok: false, errors: ["Evaluación no encontrada."] };
  if (reviews.reviews.length) await datasets.save(base.productId!, "COMPETITOR_REVIEWS", reviews.reviews);
  if (quotes.quotes.length) await datasets.save(base.productId!, "SUPPLIER_QUOTES", quotes.quotes);
  return {
    ok: true,
    context: {
      ...base,
      ...(reviews.reviews.length ? { reviews: reviews.reviews } : {}),
      ...(quotes.quotes.length ? { quotes: quotes.quotes } : {}),
    },
  };
}

/**
 * Launcher → queued run. Pasted reviews/quotes are validated and saved first (they become the product's
 * active datasets, which the worker reads when it rebuilds the context); the run itself never blocks the request.
 */
export async function queueAgentOnEvaluation(agent: DepartmentAgent, objective: string, evaluationId: string, reviewsText: string, quotesText: string) {
  const built = await contextFromEvaluation(evaluationId, reviewsText, quotesText, new Date());
  if (!built.ok) return built;
  const queued = await getAgentDispatch().enqueue({ agent, objective, evaluationId });
  return { ok: true as const, ...queued };
}
