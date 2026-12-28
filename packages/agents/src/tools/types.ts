import { DEFAULT_POLICY, MARKETPLACE_PROFILES, type CandidateInput, type GatekeeperPolicy, type MarketEconomicsInput, type MarketplaceId } from "@evolvix/gatekeeper";
import type { z } from "zod";
import type { AgentContext } from "../context.js";
import { AGENT_POLICY, type AgentPolicy } from "../policy.js";

export interface ToolEnv {
  ctx: AgentContext;
  policy: AgentPolicy;
  gatekeeper: GatekeeperPolicy;
}

/** A deterministic, side-effect-free function the agents can call. */
export interface ToolDefinition<S extends z.ZodType = z.ZodType, O = unknown> {
  name: string;
  /** Shown to the model: what it does, when to use it, what it returns. */
  description: string;
  input: S;
  run(input: z.infer<S>, env: ToolEnv): O;
}

/** Expected, user-facing tool failure (bad scenario, missing data) → is_error tool_result. */
export class ToolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ToolError";
  }
}

export function defineTool<S extends z.ZodType, O>(def: ToolDefinition<S, O>): ToolDefinition<S, O> {
  return def;
}

export function defaultEnv(ctx: AgentContext): ToolEnv {
  return { ctx, policy: AGENT_POLICY, gatekeeper: DEFAULT_POLICY };
}

export function requireCandidate(env: ToolEnv): CandidateInput {
  if (!env.ctx.candidate) throw new ToolError("No hay candidato (CandidateInput) en el contexto de la tarea.");
  return env.ctx.candidate;
}

export function marketOf(c: CandidateInput, marketplace?: MarketplaceId): MarketEconomicsInput {
  const id = marketplace ?? c.primaryMarketplace;
  const m = c.markets.find((x) => x.marketplace === id);
  if (!m) {
    throw new ToolError(`El candidato no tiene datos económicos para ${id}. Mercados disponibles: ${c.markets.map((x) => x.marketplace).join(", ")}.`);
  }
  return m;
}

export const profileOf = (id: MarketplaceId): (typeof MARKETPLACE_PROFILES)[MarketplaceId] => MARKETPLACE_PROFILES[id];
