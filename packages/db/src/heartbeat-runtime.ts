/**
 * Mejora 9 · worker heartbeat over the database. The worker calls beat(); everything else (host cron, /api/health,
 * Configuración) calls check() or health(), which never run inside the worker.
 */
import { assessWorkerHealth, createNotifier, HEARTBEAT_POLICY, OPS_POLICY, type HeartbeatRow, type Notifier, type WorkerHealth } from "@evolvix/ops";
import type { PrismaClient } from "@prisma/client";
import { getPrisma } from "./client.js";

type Env = Record<string, string | undefined>;
const ID = "worker";

export function createHeartbeatRuntime(opts: { db?: PrismaClient; env?: Env; clock?: () => Date; notifier?: Notifier } = {}) {
  const db = opts.db ?? getPrisma();
  const env = opts.env ?? process.env;
  const clock = opts.clock ?? (() => new Date());
  const notifier = opts.notifier ?? createNotifier(env);
  const mode = env.EVOLVIX_MODE === "LIVE" ? "LIVE" : "SANDBOX";
  const expectWorker = Boolean(env.REDIS_URL);

  /** The worker process: `startedAt` is its boot instant (kept across beats of the same process). */
  async function beat(startedAt: Date) {
    const now = clock();
    await db.workerHeartbeat.upsert({
      where: { id: ID },
      create: { id: ID, startedAt, beatAt: now, mode, version: OPS_POLICY.version },
      update: { startedAt, beatAt: now, mode, version: OPS_POLICY.version },
    });
  }

  async function row(): Promise<HeartbeatRow | null> {
    const r = await db.workerHeartbeat.findUnique({ where: { id: ID } });
    return r ? { startedAt: r.startedAt.toISOString(), beatAt: r.beatAt.toISOString(), mode: r.mode, version: r.version, downNotifiedAt: r.downNotifiedAt?.toISOString() ?? null } : null;
  }

  async function health(): Promise<WorkerHealth> {
    return assessWorkerHealth(await row(), clock(), expectWorker);
  }

  /** External check: assess, send the deduplicated notice (webhook in LIVE) and remember it. */
  async function check(): Promise<WorkerHealth & { delivered: string | null }> {
    const h = await health();
    if (!h.notify) return { ...h, delivered: null };
    const res = await notifier.notify([h.notify === "DOWN"
      ? { severity: "CRITICAL", title: "Worker de Evolvix caído", body: h.message, path: "/configuracion" }
      : { severity: "INFO", title: "Worker de Evolvix recuperado", body: h.message, path: "/configuracion" }]);
    await db.workerHeartbeat.update({ where: { id: ID }, data: { downNotifiedAt: h.notify === "DOWN" ? clock() : null } });
    return { ...h, delivered: res.detail };
  }

  return { beat, health, check, policy: HEARTBEAT_POLICY, expectWorker };
}

export type HeartbeatRuntime = ReturnType<typeof createHeartbeatRuntime>;
