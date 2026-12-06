"use server";

import { revalidatePath } from "next/cache";
import { DECISION_LABEL } from "@evolvix/jarvis";
import { z } from "zod";
import { recordDecision } from "@/lib/jarvis";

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
  const str = (k: string) => { const v = fd.get(k); return typeof v === "string" && v !== "" ? v : null; };
  const parsed = schema.safeParse({
    productId: str("productId"), evaluationId: str("evaluationId"), jarvisRunId: str("jarvisRunId"), type: str("type"), rationale: str("rationale") ?? "",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Decisión inválida." };
  const { productName } = await recordDecision({ ...parsed.data, decidedAt: new Date() });
  revalidatePath("/jarvis");
  revalidatePath("/");
  return { ok: true, message: `${DECISION_LABEL[parsed.data.type]}: ${productName}. Registrado en el pipeline y en la memoria de Jarvis.` };
}
