"use server";

import { guard } from "@/lib/guard";
import { revalidatePath } from "next/cache";
import { DECISION_LABEL, fmt } from "@evolvix/jarvis";
import { z } from "zod";
import { getMemory, recordDecision } from "@/lib/jarvis";
import { ensureRadarNiche, getSwarm } from "@/lib/swarm";

export type DecisionState = { ok?: boolean; message?: string; error?: string } | undefined;

const schema = z.object({
  productId: z.string().min(1),
  evaluationId: z.string().min(1).nullable(),
  jarvisRunId: z.string().min(1).nullable(),
  type: z.enum(["APPROVE", "REJECT", "HOLD"]),
  rationale: z.string().trim().min(3, "Indica el motivo de la decisión (mínimo 3 caracteres).").max(2000),
});

/** The CEO approves / rejects / holds a product. Jarvis only proposes; this is the decision. */
export async function decideAction(_: DecisionState, fd: FormData): Promise<DecisionState> {
  const who = await guard("decideAction", "OWNER", [_, fd]);
  const str = (k: string) => { const v = fd.get(k); return typeof v === "string" && v !== "" ? v : null; };
  const parsed = schema.safeParse({
    productId: str("productId"), evaluationId: str("evaluationId"), jarvisRunId: str("jarvisRunId"), type: str("type"), rationale: str("rationale") ?? "",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Decisión inválida." };
  const { productName } = await recordDecision({ ...parsed.data, decidedAt: new Date(), decidedBy: who.id ? who.name : "CEO" });
  revalidatePath("/jarvis");
  revalidatePath("/");
  return { ok: true, message: `${DECISION_LABEL[parsed.data.type]}: ${productName}. Registrado en el pipeline y en la memoria de Jarvis.` };
}

export type OpportunityState = { ok?: boolean; message?: string; error?: string; href?: string } | undefined;

const ACTION_TEXT = { APPROVE: "Aprobada para la validación de 12 puntos", MORE_DATA: "Pendiente de más datos", DISCARD: "Descartada" } as const;
const opportunitySchema = z.object({
  missionId: z.string().min(1),
  opportunityKey: z.string().min(1),
  action: z.enum(["APPROVE", "MORE_DATA", "DISCARD"]),
  note: z.string().trim().max(1000).optional(),
});

/**
 * Kanban of the Command Center: the CEO decides on a swarm opportunity. APPROVE opens (or reuses) the niche
 * `Radar · <producto>` for the 12-point validation; every decision is kept (history) and remembered by Jarvis.
 */
export async function decideOpportunityAction(_: OpportunityState, fd: FormData): Promise<OpportunityState> {
  await guard("decideOpportunityAction", "OPERATOR", [_, fd]);
  const parsed = opportunitySchema.safeParse(Object.fromEntries([...fd.entries()].map(([k, v]) => [k, typeof v === "string" ? v : ""])));
  if (!parsed.success) return { error: "Decisión inválida." };
  const { missionId, opportunityKey, action, note } = parsed.data;
  const { repo } = getSwarm();
  const brief = await repo.briefOf(missionId);
  const o = brief?.opportunities.find((x) => x.key === opportunityKey);
  if (!o) return { error: "La oportunidad ya no está en el Executive Brief." };
  const project = action === "APPROVE" ? await ensureRadarNiche(o.name) : null;
  const decidedAt = new Date();
  const d = await repo.decideOpportunity({ missionId, opportunityKey, action, note: note || null, projectId: project?.id ?? null, decidedAt });
  await getMemory().remember({
    kind: "DECISION", productId: null, sourceKey: `opportunity-decision:${d.id}`, createdAt: decidedAt,
    content: `${fmt.isoDate(decidedAt)} · Decisión del CEO sobre la oportunidad del enjambre «${o.name}» (puntuación ${Math.round(o.score * 100)}): ${ACTION_TEXT[action]}.${note ? ` ${note}` : ""}`,
    metadata: { opportunityDecisionId: d.id, missionId, opportunityKey },
  });
  revalidatePath("/jarvis");
  const href = project ? `/nichos/${project.id}?prefill=${encodeURIComponent(`${missionId}:${opportunityKey}`)}#evaluar` : undefined;
  return { ok: true, message: `${o.name}: ${ACTION_TEXT[action].toLowerCase()}.`, ...(href ? { href } : {}) };
}
