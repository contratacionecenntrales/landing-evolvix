"use server";

import { guard } from "@/lib/guard";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { DEPARTMENT_AGENTS, LlmNotConfiguredError, type DepartmentAgent } from "@evolvix/agents";
import { getAgentDispatch, queueAgentOnEvaluation } from "@/lib/agents";

export type AgentFormState = { error?: string; values?: Record<string, string> } | undefined;

export async function runAgentAction(evaluationId: string, _: AgentFormState, fd: FormData): Promise<AgentFormState> {
  await guard("runAgentAction", "OPERATOR", [evaluationId, _, fd]);
  const values = Object.fromEntries([...fd.entries()].map(([k, v]) => [k, typeof v === "string" ? v : ""]));
  const agent = values.agent as DepartmentAgent;
  if (!(DEPARTMENT_AGENTS as readonly string[]).includes(agent)) return { error: "Agente desconocido.", values };
  const objective = (values.objective ?? "").trim();
  if (objective.length < 5) return { error: "Describe la tarea (mínimo 5 caracteres).", values };
  let runId: string;
  try {
    const out = await queueAgentOnEvaluation(agent, objective, evaluationId, values.reviews ?? "", values.quotes ?? "");
    if (!out.ok) return { error: out.errors.join(" "), values };
    runId = out.runId;
  } catch (e) {
    if (e instanceof LlmNotConfiguredError) return { error: e.message, values };
    throw e;
  }
  revalidatePath("/agentes");
  redirect(`/agentes/${runId}`);
}

/** «Reintentar»: the same agent, task and evaluation as a new queued run. */
export async function retryAgentRunAction(runId: string): Promise<{ error?: string } | undefined> {
  await guard("retryAgentRunAction", "OPERATOR", [runId]);
  let next: string;
  try {
    next = (await getAgentDispatch().retry(runId)).runId;
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
  revalidatePath("/agentes");
  redirect(`/agentes/${next}`);
}
