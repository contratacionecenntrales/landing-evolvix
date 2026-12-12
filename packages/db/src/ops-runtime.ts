import type { PrismaClient } from "@prisma/client";
import { createMarketplaceGateway } from "@evolvix/marketplaces";
import { createNotifier, InlineQueue, OpsService, type JobQueue } from "@evolvix/ops";
import { getPrisma } from "./client.js";
import { createRepos } from "./index.js";
import { activeGatekeeperPolicy, createLearningRuntime } from "./learning.js";
import { createPortfolioRuntime } from "./portfolio-runtime.js";

type Env = Record<string, string | undefined>;

/**
 * Composition root of the operations jobs over Postgres: the same OpsService runs inline (no
 * REDIS_URL, e.g. SANDBOX demos) or inside the BullMQ worker (apps/worker).
 */
export function createOpsRuntime(opts: {
  db?: PrismaClient; env?: Env; clock?: () => Date;
  /** Clock of the marketplace connectors only (SANDBOX replays the recordings valid at that instant). */
  marketClock?: () => Date;
} = {}) {
  const db = opts.db ?? getPrisma();
  const env = opts.env ?? process.env;
  const clock = opts.clock ?? (() => new Date());
  const repos = createRepos(db);
  const gateway = () => createMarketplaceGateway(env, { clock: opts.marketClock ?? clock }).gateway;
  // F8: the weekly stress watch runs the bulk analysis of the pipeline inside the job (never re-queued)
  const portfolio = createPortfolioRuntime({ db, env, clock, runner: "worker" });
  // F11: the weekly sales job reads the followed launches and recalibrates through the learning runtime
  const learning = createLearningRuntime({ db, env, clock });
  const ops = new OpsService({ store: repos.ops, gateway, data: repos.jarvisData, notifier: createNotifier(env), clock, portfolio, launches: learning.salesPort,
    gatekeeperPolicy: async () => (await activeGatekeeperPolicy(db)).policy });

  /** BullMQ when REDIS_URL is set, inline otherwise. */
  async function queue(): Promise<JobQueue> {
    if (!env.REDIS_URL) return new InlineQueue(ops);
    const { BullQueue } = await import("@evolvix/ops/bull");
    return new BullQueue(env.REDIS_URL);
  }

  return { db, repos, ops, queue, gateway, connectors: () => gateway().status() };
}
export type OpsRuntime = ReturnType<typeof createOpsRuntime>;
