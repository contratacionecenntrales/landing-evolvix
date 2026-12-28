import Anthropic from "@anthropic-ai/sdk";
import type { LlmProvider, LlmRequest, LlmResponse, ModelRequest, TextSink } from "./provider.js";

/** Minimal streaming surface (the SDK's BetaMessageStream satisfies it). */
export interface BetaStreamLike {
  on(event: "text", listener: (delta: string, snapshot: string) => void): unknown;
  finalMessage(): Promise<Anthropic.Beta.BetaMessage>;
}

/** Minimal surface of the SDK client used here (lets tests inject a fake). */
export interface BetaMessagesClient {
  beta: {
    messages: {
      create(params: Anthropic.Beta.MessageCreateParamsNonStreaming): Promise<Anthropic.Beta.BetaMessage>;
      stream?(params: Anthropic.Beta.MessageCreateParamsNonStreaming): BetaStreamLike;
    };
  };
}

export interface AnthropicProviderOptions {
  /** Model id from configuration (EVOLVIX_LLM_MODEL). */
  model: string;
  client?: BetaMessagesClient;
  /** Server-side refusal fallback (default on). */
  fallbacks?: boolean;
}

const FALLBACK_BETA = "server-side-fallback-2026-07-01";

/**
 * LIVE provider: Claude Messages API with adaptive thinking, effort from the agent policy and the
 * server-side refusal fallback. The system prompt is cached (tools + system are a stable prefix per
 * agent). Assistant content is returned untouched so thinking blocks are replayed unchanged.
 */
export class AnthropicProvider implements LlmProvider {
  readonly mode = "LIVE" as const;
  readonly model: string;
  private readonly client: BetaMessagesClient;
  private readonly fallbacks: boolean;

  constructor(opts: AnthropicProviderOptions) {
    this.model = opts.model;
    this.client = opts.client ?? new Anthropic();
    this.fallbacks = opts.fallbacks ?? true;
  }

  buildParams(req: ModelRequest): Anthropic.Beta.MessageCreateParamsNonStreaming {
    return {
      model: this.model,
      max_tokens: req.maxTokens,
      thinking: { type: "adaptive" },
      output_config: { effort: req.effort },
      system: [{ type: "text", text: req.system, cache_control: { type: "ephemeral" } }],
      tools: req.tools,
      tool_choice: { type: "auto" },
      messages: req.messages,
      ...(this.fallbacks ? { betas: [FALLBACK_BETA], fallbacks: "default" as const } : {}),
    };
  }

  async createMessage(req: LlmRequest): Promise<LlmResponse> {
    return this.send(req);
  }

  async send(req: ModelRequest): Promise<LlmResponse> {
    return toResponse(await this.client.beta.messages.create(this.buildParams(req)));
  }

  /** Streaming request: text deltas go to `onText` as they arrive; resolves with the full message. */
  async stream(req: ModelRequest, onText: TextSink): Promise<LlmResponse> {
    const streamFn = this.client.beta.messages.stream;
    if (!streamFn) return this.send(req);
    const s = streamFn.call(this.client.beta.messages, this.buildParams(req));
    s.on("text", (delta) => onText(delta));
    return toResponse(await s.finalMessage());
  }
}

function toResponse(m: Anthropic.Beta.BetaMessage): LlmResponse {
  return {
    id: m.id,
    model: m.model,
    content: m.content,
    stopReason: m.stop_reason,
    stopDetails: m.stop_details ? { category: m.stop_details.category ?? null, explanation: m.stop_details.explanation ?? null } : null,
    usage: {
      inputTokens: m.usage.input_tokens + (m.usage.cache_creation_input_tokens ?? 0) + (m.usage.cache_read_input_tokens ?? 0),
      outputTokens: m.usage.output_tokens,
      cacheReadTokens: m.usage.cache_read_input_tokens ?? 0,
    },
  };
}
