import Anthropic from "@anthropic-ai/sdk";

/** Minimal surface of the official SDK the check needs (injectable in tests). */
export interface ModelsClient {
  models: { retrieve(modelId: string): Promise<{ id: string; display_name?: string }> };
}

/**
 * Conexiones (F10): checks the Claude API credentials and that the configured model exists, with a free
 * read-only call (Models API). Never sends a prompt. Returns a short Spanish description.
 */
export async function probeAnthropic(env: Record<string, string | undefined>, client?: ModelsClient): Promise<string> {
  const model = env.EVOLVIX_LLM_MODEL?.trim();
  if (!model) throw new Error("Falta EVOLVIX_LLM_MODEL.");
  const c: ModelsClient = client ?? new Anthropic();
  try {
    const m = await c.models.retrieve(model);
    return `Credenciales válidas; el modelo configurado existe (${m.display_name ?? m.id}).`;
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new Error("La API de Claude rechazó las credenciales (401): revisa ANTHROPIC_API_KEY o `ant auth login`.");
    if (e instanceof Anthropic.PermissionDeniedError) throw new Error("La organización no tiene acceso a ese modelo (403).");
    if (e instanceof Anthropic.NotFoundError) throw new Error("El modelo de EVOLVIX_LLM_MODEL no existe (404): copia el id exacto desde la consola.");
    throw e;
  }
}
