"use server";

import { guard } from "@/lib/guard";
import { redirect } from "next/navigation";
import { ensureRadarNiche, getSwarm } from "@/lib/swarm";

/**
 * «Enviar a validación de 12 puntos»: opens (or reuses) the niche `Radar · <producto>` and its evaluation
 * form prefilled with what the swarm knows. Nothing is evaluated here: the Gatekeeper runs on submit.
 */
export async function sendToValidationAction(missionId: string, opportunityKey: string): Promise<void> {
  await guard("sendToValidationAction", "OPERATOR", [missionId, opportunityKey]);
  const brief = await getSwarm().repo.briefOf(missionId);
  const opp = brief?.opportunities.find((o) => o.key === opportunityKey);
  if (!opp) throw new Error("Oportunidad no encontrada en el Executive Brief.");
  const project = await ensureRadarNiche(opp.name);
  redirect(`/nichos/${project.id}?prefill=${encodeURIComponent(`${missionId}:${opportunityKey}`)}#evaluar`);
}
