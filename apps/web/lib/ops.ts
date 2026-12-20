import "server-only";
import { createOpsRuntime, type OpsRuntime } from "@evolvix/db";
import type { Marketplace } from "@prisma/client";
import type { JobQueue } from "@evolvix/ops";
import { OPS_POLICY } from "@evolvix/ops";

let runtime: OpsRuntime | undefined;
let queue: Promise<JobQueue> | undefined;

export function getOps(): OpsRuntime {
  runtime ??= createOpsRuntime();
  return runtime;
}

/** BullMQ producer when REDIS_URL is set (jobs run in `pnpm worker`), inline otherwise. Kept open. */
export function getQueue(): Promise<JobQueue> {
  queue ??= getOps().queue();
  return queue;
}

export async function alertCounts(marketplaces?: Marketplace[] | null) {
  try {
    return await getOps().repos.ops.alertCounts(marketplaces);
  } catch {
    return { open: 0, acknowledged: 0, critical: 0 };
  }
}

export async function operationsOverview() {
  const { repos, connectors } = getOps();
  const q = await getQueue();
  const [listings, runs, briefing] = await Promise.all([repos.ops.listingsOverview(), repos.ops.runs(15), repos.ops.latestBriefing()]);
  let queueInfo: { counts: Record<string, number>; schedulers: Array<{ id: string; pattern: string | null; tz: string | null; next: number | null }> } | null = null;
  let queueError: string | null = null;
  if (q.mode === "bullmq") {
    try {
      const bq = q as unknown as { counts(): Promise<Record<string, number>>; schedulers(): Promise<NonNullable<typeof queueInfo>["schedulers"]> };
      queueInfo = { counts: await bq.counts(), schedulers: await bq.schedulers() };
    } catch (e) {
      queueError = e instanceof Error ? e.message : String(e);
    }
  }
  return { listings, runs, briefing, connectors: connectors(), queueMode: q.mode, queueInfo, queueError, policy: OPS_POLICY };
}

/** Every product with its latest cross-market Amazon study (images + per-marketplace verdicts). */
export async function productsOverview() {
  return getOps().repos.ops.productsWithStudies();
}

export async function productDetail(id: string) {
  return getOps().repos.ops.productStudy(id);
}
