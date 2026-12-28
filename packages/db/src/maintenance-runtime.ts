/**
 * Agentes de mantenimiento (2026-12-21) over the database: read the facts (connections' state after the panel's keys,
 * last checks, panel changes, the watchers' own tables) → `maintenancePlan` (pure) → run the checks it orders
 * (read-only probes and real-sample format checks) → MaintenanceRun. The worker runs a round every 5 minutes; without a
 * worker the Claves room runs one on open when the last is older than that. Never changes a key, never shows one.
 */
import type { Prisma, PrismaClient } from "@prisma/client";
import {
  CONNECTIONS, connectionsOverview, IMPROVEMENT_POLICY, MAINTENANCE_POLICY, maintenancePlan, READINESS_KEYS,
  type ConnectionKey, type MaintenanceFacts, type MaintenancePlan, type MaintenancePolicy,
} from "@evolvix/ops";
import type { Transport } from "@evolvix/marketplaces";
import { getPrisma } from "./client.js";
import { createConnectionsRuntime } from "./connections-runtime.js";
import { createHeartbeatRuntime } from "./heartbeat-runtime.js";
import { createVaultRuntime } from "./vault-runtime.js";

type Env = Record<string, string | undefined>;
const LOST_RUN_MS = 30 * 60_000;
const short = (e: unknown) => (e instanceof Error ? e.message : String(e)).split("\n")[0]!
  .replace(/postgres(ql)?:\/\/\S+/g, "postgresql://…").replace(/(token|key|secret)=\S+/gi, "$1=…").slice(0, 200);

export interface MaintenanceResult { kind: "PROBE" | "READINESS"; key: ConnectionKey; name: string; ok: boolean | null; detail: string }

export function createMaintenanceRuntime(opts: { db?: PrismaClient; env?: Env; clock?: () => Date; policy?: MaintenancePolicy; transport?: Transport } = {}) {
  const db = opts.db ?? getPrisma();
  const env = opts.env ?? process.env;
  const clock = opts.clock ?? (() => new Date());
  const policy = opts.policy ?? MAINTENANCE_POLICY;
  const vault = createVaultRuntime({ db, env, clock });
  const connections = createConnectionsRuntime({ db, env, clock, ...(opts.transport ? { transport: opts.transport } : {}) });
  const heartbeat = createHeartbeatRuntime({ db, env, clock });
  const mode: "LIVE" | "SANDBOX" = env.EVOLVIX_MODE === "LIVE" ? "LIVE" : "SANDBOX";

  async function facts(): Promise<MaintenanceFacts> {
    const applied = await vault.apply(); // the crew always works with the panel's keys in force
    const now = clock();
    const [changes, checks, samples, health, improve, rows] = await Promise.all([
      vault.changes(),
      db.connectionCheck.findMany({ where: { ok: { not: null } }, orderBy: [{ checkedAt: "desc" }, { id: "desc" }], take: 300 }),
      db.readinessCheck.findMany({ orderBy: [{ checkedAt: "desc" }, { id: "desc" }], take: 300 }),
      heartbeat.health(),
      db.improvementRun.findFirst({ orderBy: { startedAt: "desc" } }),
      db.credential.count(),
    ]);
    const lastProbe = new Map<string, (typeof checks)[number]>();
    for (const c of checks) if (!lastProbe.has(c.key)) lastProbe.set(c.key, c);
    const lastSample = new Map<string, (typeof samples)[number]>();
    for (const s of samples) if (!lastSample.has(s.key)) lastSample.set(s.key, s);
    const overview = connectionsOverview(env);
    const st = vault.status();
    return {
      now: now.toISOString(), mode,
      connections: overview.connections.map((c) => {
        const vars = [...new Set([...c.def.requires.flatMap((r) => r.anyOf), ...(c.def.optional ?? []), ...(c.def.atLeastOne?.vars ?? [])])];
        const changed = vars.map((v) => changes[v]).filter(Boolean).sort((a, b) => b!.getTime() - a!.getTime())[0] ?? null;
        const p = lastProbe.get(c.key);
        const r = lastSample.get(c.key);
        return {
          key: c.key, name: c.def.name, state: c.state, probe: Boolean(c.def.probe), readiness: READINESS_KEYS.includes(c.key) && c.key !== "HELIUM10",
          changedAt: changed?.toISOString() ?? null,
          lastProbe: p ? { at: p.checkedAt.toISOString(), ok: Boolean(p.ok), detail: p.detail } : null,
          lastReadiness: r ? { at: r.checkedAt.toISOString(), status: r.status, summary: r.summary } : null,
        };
      }),
      vault: { stored: rows, fromPanel: applied.names.length, unreadable: applied.unreadable, keySource: st.keySource, lastAppliedAt: applied.at.toISOString() },
      watchers: [
        { key: "MAINT_HEARTBEAT", name: "Vigía del worker", lastAt: health.ageSeconds === null ? null : new Date(now.getTime() - health.ageSeconds * 1000).toISOString(), ok: health.status !== "DOWN", detail: health.message, everyMinutes: 1 },
        { key: "MAINT_AUDITOR", name: "Auditor de mejora continua", lastAt: improve?.startedAt.toISOString() ?? null, ok: !improve?.error, detail: improve ? (improve.error ? `Falló: ${short(improve.error)}` : `${improve.found} mejora(s) pendientes en la última auditoría`) : "Aún no ha auditado.", everyMinutes: IMPROVEMENT_POLICY.everyMinutes },
      ],
    };
  }

  async function plan(): Promise<{ facts: MaintenanceFacts; plan: MaintenancePlan }> {
    const f = await facts();
    return { facts: f, plan: maintenancePlan(f, policy) };
  }

  /** One round of the crew: applies the keys, checks what is due and saves the round. Never overlaps another. */
  async function tick(trigger: string) {
    const startedAt = clock();
    const running = await db.maintenanceRun.count({ where: { status: "RUNNING", startedAt: { gte: new Date(startedAt.getTime() - LOST_RUN_MS) } } });
    const { plan: p } = await plan();
    if (running) return { runId: null, plan: p, results: [] as MaintenanceResult[], skipped: "Otra ronda de mantenimiento sigue en marcha." };
    const row = await db.maintenanceRun.create({ data: { trigger, mode, policyVersion: policy.version, status: "RUNNING", plan: p as unknown as Prisma.InputJsonValue, results: [], startedAt } });
    const results: MaintenanceResult[] = [];
    for (const a of p.actions) {
      try {
        if (a.kind === "PROBE") {
          const r = await connections.probe(a.key, `maintenance:${row.id}`);
          results.push({ kind: a.kind, key: a.key, name: a.name, ok: r.ok, detail: r.detail });
        } else {
          const r = await connections.checkReadiness(a.key, `maintenance:${row.id}`);
          results.push({ kind: a.kind, key: a.key, name: a.name, ok: r.status === "READY" ? true : r.status === "INCONCLUSIVE" || r.status === "NOT_CONFIGURED" ? null : false, detail: r.summary });
        }
      } catch (e) { results.push({ kind: a.kind, key: a.key, name: a.name, ok: false, detail: short(e) }); }
    }
    const failed = results.filter((r) => r.ok === false).length;
    await db.maintenanceRun.update({
      where: { id: row.id },
      data: {
        status: failed ? (failed === results.length ? "FAILED" : "PARTIAL") : "SUCCEEDED", results: results as unknown as Prisma.InputJsonValue,
        probes: results.filter((r) => r.kind === "PROBE").length, samples: results.filter((r) => r.kind === "READINESS").length, failed, finishedAt: clock(),
      },
    });
    return { runId: row.id, plan: p, results, skipped: null };
  }

  /** A round only if the last one is older than the policy's interval (the room without a worker). */
  async function due(trigger: string) {
    const last = await db.maintenanceRun.findFirst({ orderBy: { startedAt: "desc" }, select: { startedAt: true } });
    if (last && clock().getTime() - last.startedAt.getTime() < policy.tickEveryMinutes * 60_000) return null;
    return tick(trigger);
  }

  async function overview() {
    const [{ facts: f, plan: p }, runs, credentials] = await Promise.all([
      plan(),
      db.maintenanceRun.findMany({ orderBy: { startedAt: "desc" }, take: 12 }),
      vault.list(),
    ]);
    return { facts: f, plan: p, runs, credentials, vault: vault.status(), policy, connections: CONNECTIONS };
  }

  return { db, policy, vault, facts, plan, tick, due, overview };
}
export type MaintenanceRuntime = ReturnType<typeof createMaintenanceRuntime>;
