import type Anthropic from "@anthropic-ai/sdk";
import type { AgentDefinition } from "../agents/definitions.js";
import type { AgentContext } from "../context.js";

export type ContentBlock = Anthropic.Beta.BetaContentBlock;
export type MessageParam = Anthropic.Beta.BetaMessageParam;
export type ToolSpec = Anthropic.Beta.BetaTool;

/** What is actually sent to the model (shared by department agents and Jarvis). */
export interface ModelRequest {
  system: string;
  tools: ToolSpec[];
  messages: MessageParam[];
  maxTokens: number;
  effort: "low" | "medium" | "high" | "xhigh" | "max";
}

export interface LlmRequest extends ModelRequest {
  agent: AgentDefinition;
  /** Server-side task context. LIVE providers never send it; SANDBOX plans from it. */
  context: AgentContext;
}

/** Receives text deltas as the model writes them (streaming). */
export type TextSink = (delta: string) => void;

export interface LlmResponse {
  id: string;
  /** Model that actually served the turn (after any server-side fallback). */
  model: string;
  content: ContentBlock[];
  stopReason: Anthropic.Beta.BetaStopReason | null;
  stopDetails: { category: string | null; explanation: string | null } | null;
  usage: { inputTokens: number; outputTokens: number; cacheReadTokens: number };
}

/** Dependency-injection point for the language model (LIVE Anthropic API or deterministic SANDBOX). */
export interface LlmProvider {
  readonly mode: "LIVE" | "SANDBOX";
  readonly model: string;
  createMessage(request: LlmRequest): Promise<LlmResponse>;
}
