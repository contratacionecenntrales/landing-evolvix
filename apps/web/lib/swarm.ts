import "server-only";
import { createSwarmRuntime, type SwarmRuntime } from "@evolvix/db";
import { evaluationDefaults, INTEL_POLICY, type FactoryOffer, type IntelMarket } from "@evolvix/intelligence";
import type { MissionPort } from "@evolvix/jarvis";
import { getRepos } from "./niche";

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

/** Niche `Radar · <producto>` (Amazon US) for the 12-point validation of a swarm opportunity: reused if it exists. */
export async function ensureRadarNiche(name: string) {
  const { projects } = getRepos();
  const title = `Radar · ${name}`;
  const existing = (await projects.list()).find((p) => p.name === title);
  return existing ?? (await projects.create({ name: title, marketplace: "AMAZON_US", establishedBrands: [] }));
}

/** Jarvis' window on the swarm: launch from the chat, read the Managers' briefs (never the scouts' reports). */
export function missionPort(): MissionPort {
  return {
    async launch(query, overrides = {}) {
      const { launch, repo } = getSwarm();
      const markets = (overrides.markets ?? []).filter((m): m is IntelMarket => (INTEL_POLICY.plan.defaultMarkets as string[]).includes(m));
      const { missionId, mode } = await launch(query, { ...(overrides.keywords?.length ? { keywords: overrides.keywords } : {}), ...(markets.length ? { markets } : {}) });
      const m = await repo.loadMission(missionId);
      const plan = m!.mission.plan;
      return { missionId, mode, niche: plan.niche, keywords: plan.keywords, markets: plan.markets, projectId: plan.projectId };
    },
    recent: (limit) => getSwarm().repo.missionDigests(limit),
  };
}
