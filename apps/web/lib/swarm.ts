import "server-only";
import { createSwarmRuntime, type SwarmRuntime } from "@evolvix/db";
import { evaluationDefaults, type FactoryOffer } from "@evolvix/intelligence";

let runtime: SwarmRuntime | undefined;

/** Swarm over Postgres: missions run in `pnpm worker` (REDIS_URL) or detached in this process. */
export function getSwarm(): SwarmRuntime {
  runtime ??= createSwarmRuntime({ runner: "web" });
  return runtime;
}

/**
 * `?prefill=<missionId>:<opportunityKey>` (Radar → «Enviar a validación de 12 puntos») → the evaluation
 * form values the swarm knows (factory offer from the mission's factory report). Null if not found.
 */
export async function radarPrefill(prefill: string | undefined) {
  if (!prefill) return null;
  const i = prefill.indexOf(":");
  if (i < 1) return null;
  const missionId = prefill.slice(0, i);
  const key = prefill.slice(i + 1);
  const { repo } = getSwarm();
  const brief = await repo.briefOf(missionId);
  const opportunity = brief?.opportunities.find((o) => o.key === key);
  if (!opportunity) return null;
  const offer = opportunity.factory ? ((await repo.reportItem(missionId, "FACTORY", opportunity.factory.offerId)) as FactoryOffer | null) : null;
  return { missionId, opportunity, offer, values: evaluationDefaults(opportunity, offer) };
}
