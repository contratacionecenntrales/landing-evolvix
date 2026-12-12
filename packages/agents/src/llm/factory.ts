import { AnthropicProvider } from "./anthropic.js";
import { OpenAIProvider } from "./openai.js";
import type { LlmProvider } from "./provider.js";
import { SandboxProvider } from "./sandbox.js";

export class LlmNotConfiguredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LlmNotConfiguredError";
  }
}

export type LlmVendor = "openai" | "anthropic";

/**
 * Which LIVE vendor serves the agents and Jarvis: EVOLVIX_LLM_PROVIDER (openai | anthropic). Unset → OpenAI, the
 * company's choice (2026-12-09), unless only Claude credentials are configured (older servers keep working).
 */
export function llmVendor(env: Record<string, string | undefined>): LlmVendor {
  const v = env.EVOLVIX_LLM_PROVIDER?.trim().toLowerCase();
  if (v === "openai" || v === "anthropic") return v;
  if (v) throw new LlmNotConfiguredError(`EVOLVIX_LLM_PROVIDER no válido («${v}»): usa openai o anthropic.`);
  const claudeOnly = !env.OPENAI_API_KEY && Boolean(env.ANTHROPIC_API_KEY || env.ANTHROPIC_AUTH_TOKEN || env.ANTHROPIC_PROFILE);
  return claudeOnly ? "anthropic" : "openai";
}

/**
 * LIVE only when explicitly requested (EVOLVIX_MODE=LIVE) and configured: the vendor's credentials and the model id
 * (EVOLVIX_LLM_MODEL, never fixed in code). Otherwise SANDBOX — never a silent half-configured LIVE.
 */
export function createLlmProvider(env: Record<string, string | undefined> = process.env): LlmProvider {
  if (env.EVOLVIX_MODE !== "LIVE") return new SandboxProvider();
  const vendor = llmVendor(env);
  const model = env.EVOLVIX_LLM_MODEL?.trim();
  if (!model) throw new LlmNotConfiguredError(`EVOLVIX_MODE=LIVE requiere EVOLVIX_LLM_MODEL (id del modelo de ${vendor === "openai" ? "OpenAI" : "Claude"}).`);
  if (vendor === "openai") {
    if (!env.OPENAI_API_KEY) throw new LlmNotConfiguredError("EVOLVIX_MODE=LIVE requiere OPENAI_API_KEY (clave de la API de OpenAI).");
    return new OpenAIProvider({
      model, apiKey: env.OPENAI_API_KEY, baseUrl: env.OPENAI_BASE_URL || undefined, organization: env.OPENAI_ORG_ID || undefined,
      project: env.OPENAI_PROJECT_ID || undefined, reasoning: env.EVOLVIX_LLM_REASONING === "on",
    });
  }
  if (!env.ANTHROPIC_API_KEY && !env.ANTHROPIC_AUTH_TOKEN && !env.ANTHROPIC_PROFILE) {
    throw new LlmNotConfiguredError("EVOLVIX_LLM_PROVIDER=anthropic requiere ANTHROPIC_API_KEY (o un perfil de `ant auth login`).");
  }
  return new AnthropicProvider({ model });
}
