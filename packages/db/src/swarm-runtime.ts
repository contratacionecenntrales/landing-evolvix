import type { PrismaClient } from "@prisma/client";
import { createIntelligenceConnectors, SwarmEngine, type IntelMarket, type MissionResult } from "@evolvix/intelligence";
import { getPrisma } from "./client.js";
import { ImportsRepo } from "./imports.js";
import { SwarmRepo } from "./swarm.js";

type Env = Record<string, string | undefined>;

/**
 * Composition root of the swarm over Postgres. `launch` creates the mission (tasks QUEUED) and returns
 * its id at once; the engine then runs in the BullMQ worker (REDIS_URL) or in this process, detached.
 * Either way every step lands in SwarmEvent, which the SSE stream reads.
 */
export function createSwarmRuntime(opts: { db?: PrismaClient; env?: Env; clock?: () => Date; marketClock?: () => Date; runner?: "web" | "worker" | "cli" } = {}) {
  const db = opts.db ?? getPrisma();
  const env = opts.env ?? process.env;
  const clock = opts.clock ?? (() => new Date());
  const runner = opts.runner ?? "web";
  const repo = new SwarmRepo(db, new ImportsRepo(db), env.REDIS_URL && runner === "web" ? "worker" : runner);
  const engine = () => new SwarmEngine({
    store: repo, now: clock, helium10: repo.helium10,
    connectors: createIntelligenceConnectors(env, { clock: opts.marketClock ?? clock }),
  });

  async function launch(query: string, overrides: { keywords?: string[]; markets?: IntelMarket[]; projectId?: string | null } = {}) {
    const e = engine();
    const { mission } = await e.createMission(query, overrides);
    if (env.REDIS_URL && runner !== "cli") {
      const { enqueueSwarmMission } = await import("@evolvix/ops/bull");
      await enqueueSwarmMission(env.REDIS_URL, mission.id);
      return { missionId: mission.id, mode: "queued" as const };
    }
    if (runner === "cli") return { missionId: mission.id, mode: "created" as const }; // the CLI runs it and waits
    // in-process: detached, the caller streams the events
    void e.run(mission.id).catch(async (err: unknown) => {
      await repo.updateMission(mission.id, { status: "FAILED", error: err instanceof Error ? err.message : String(err), finishedAt: clock().toISOString() }).catch(() => undefined);
    });
    return { missionId: mission.id, mode: "inline" as const };
  }

  const run = (missionId: string): Promise<MissionResult> => engine().run(missionId);
  return { db, repo, launch, run };
}
export type SwarmRuntime = ReturnType<typeof createSwarmRuntime>;
