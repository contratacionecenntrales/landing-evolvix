import { AnthropicProvider } from "./anthropic.js";
import type { LlmProvider } from "./provider.js";
import { SandboxProvider } from "./sandbox.js";

export class LlmNotConfiguredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LlmNotConfiguredError";
  }
}

/**
 * LIVE only when explicitly requested (EVOLVIX_MODE=LIVE) and configured: credentials
 * (ANTHROPIC_API_KEY or another credential the SDK resolves) and the model id (EVOLVIX_LLM_MODEL).
 * Otherwise SANDBOX — never a silent half-configured LIVE.
 */
export function createLlmProvider(env: Record<string, string | undefined> = process.env): LlmProvider {
  if (env.EVOLVIX_MODE !== "LIVE") return new SandboxProvider();
  const model = env.EVOLVIX_LLM_MODEL?.trim();
  if (!model) throw new LlmNotConfiguredError("EVOLVIX_MODE=LIVE requiere EVOLVIX_LLM_MODEL (id del modelo Claude).");
  if (!env.ANTHROPIC_API_KEY && !env.ANTHROPIC_AUTH_TOKEN && !env.ANTHROPIC_PROFILE) {
    throw new LlmNotConfiguredError("EVOLVIX_MODE=LIVE requiere ANTHROPIC_API_KEY (o un perfil de `ant auth login`).");
  }
  return new AnthropicProvider({ model });
}
