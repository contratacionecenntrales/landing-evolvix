import { AnthropicProvider, createLlmProvider, OpenAIProvider, type LlmProvider, type LlmResponse, type ModelRequest, type TextSink } from "@evolvix/agents";

/** A LIVE provider that streams (Claude or OpenAI). */
export interface StreamingProvider { readonly model: string; stream(req: ModelRequest, onText: TextSink): Promise<LlmResponse> }
import type { RoutedMessage } from "./intent.js";
import { SandboxJarvisLlm } from "./sandbox.js";
import type { Focus } from "./tools.js";

export interface JarvisSituation {
  message: string;
  focus: Focus | null;
  routing: RoutedMessage;
  /** Gatekeeper policy version in force (quoted when the CEO states a criterion). */
  gatekeeperVersion: string;
}

export interface JarvisLlmRequest extends ModelRequest {
  /** Server-side view of the turn. LIVE never sends it; SANDBOX plans from it. */
  situation: JarvisSituation;
}

/** Streaming model port for Jarvis (LIVE Claude API or deterministic SANDBOX planner). */
export interface JarvisLlm {
  readonly mode: "LIVE" | "SANDBOX";
  readonly model: string;
  respond(req: JarvisLlmRequest, onText: TextSink): Promise<LlmResponse>;
}

/** LIVE: the configured vendor (OpenAI by default, or Claude), streamed: text deltas reach the Command Center as they are written. */
export class LiveJarvisLlm implements JarvisLlm {
  readonly mode = "LIVE" as const;
  constructor(private readonly provider: StreamingProvider) {}
  get model() { return this.provider.model; }
  respond(req: JarvisLlmRequest, onText: TextSink): Promise<LlmResponse> {
    const { situation: _s, ...model } = req;
    return this.provider.stream(model, onText);
  }
}

/**
 * Same switch as the department agents (EVOLVIX_MODE=LIVE + model + credentials → OpenAI or Claude;
 * otherwise SANDBOX). Returns the agent provider too, so Jarvis and its agents share one mode.
 */
export function createJarvisLlms(env: Record<string, string | undefined> = process.env): { jarvis: JarvisLlm; agents: LlmProvider } {
  const agents = createLlmProvider(env);
  const jarvis = agents instanceof AnthropicProvider || agents instanceof OpenAIProvider ? new LiveJarvisLlm(agents) : new SandboxJarvisLlm();
  return { jarvis, agents };
}
