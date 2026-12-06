"use server";

import { redirect } from "next/navigation";
import { getRepos } from "@/lib/niche";
import { getSwarm } from "@/lib/swarm";

/**
 * «Enviar a validación de 12 puntos»: opens (or reuses) the niche `Radar · <producto>` and its evaluation
 * form prefilled with what the swarm knows. Nothing is evaluated here: the Gatekeeper runs on submit.
 */
export async function sendToValidationAction(missionId: string, opportunityKey: string): Promise<void> {
  const brief = await getSwarm().repo.briefOf(missionId);
  const opp = brief?.opportunities.find((o) => o.key === opportunityKey);
  if (!opp) throw new Error("Oportunidad no encontrada en el Executive Brief.");
  const { projects } = getRepos();
  const name = `Radar · ${opp.name}`;
  const existing = (await projects.list()).find((p) => p.name === name);
  const project = existing ?? (await projects.create({ name, marketplace: "AMAZON_US", establishedBrands: [] }));
  redirect(`/nichos/${project.id}?prefill=${encodeURIComponent(`${missionId}:${opportunityKey}`)}#evaluar`);
}
