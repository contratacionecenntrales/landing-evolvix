import "server-only";
import { createImprovementRuntime, type ImprovementRuntime } from "@evolvix/db";

let rt: ImprovementRuntime | undefined;

/** Mejora continua over Postgres: the auditor's backlog, the CEO's decisions and the navigation counter. */
export function getImprovement(): ImprovementRuntime {
  rt ??= createImprovementRuntime();
  return rt;
}

export async function improvementNotice(): Promise<number> {
  try { return await getImprovement().notice(); } catch { return 0; }
}

/**
 * Without the worker (no Redis) nothing audits on a schedule: the room audits when it opens and the last audit is
 * older than the policy interval, so the backlog is never staler than one interval while someone looks at it.
 */
export async function auditIfStale(now = new Date()): Promise<void> {
  const r = getImprovement();
  const last = (await r.overview()).lastRun;
  if (!last || now.getTime() - last.startedAt.getTime() >= r.policy.everyMinutes * 60_000) await r.audit("web");
}
