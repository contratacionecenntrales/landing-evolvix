import type { Prisma, PrismaClient } from "@prisma/client";
import { probeAnthropic } from "@evolvix/agents";
import { INTEL_POLICY } from "@evolvix/intelligence";
import { createEmbedder } from "@evolvix/jarvis";
import { fetchTransport, type Transport } from "@evolvix/marketplaces";
import { CONNECTIONS, connectionsOverview, probeConnection, type ConnectionKey, type ProbeResult } from "@evolvix/ops";
import { getPrisma } from "./client.js";

type Env = Record<string, string | undefined>;

/** Demo/test niches never count as real Helium 10 data. */
const DEMO_PROJECT = /sandbox|demo|e2e|prueba/i;

/**
 * Composition root of the Conexiones room (F10): status from the environment's variable names, read-only
 * credential checks persisted as ConnectionCheck, and the data-contract violations the swarm has met.
 */
export function createConnectionsRuntime(opts: { db?: PrismaClient; env?: Env; clock?: () => Date; transport?: Transport; now?: () => number } = {}) {
  const db = opts.db ?? getPrisma();
  const env = opts.env ?? process.env;
  const clock = opts.clock ?? (() => new Date());
  const transport = opts.transport ?? fetchTransport(15_000);
  const now = opts.now ?? (() => performance.now());

  async function helium10() {
    const imports = await db.dataImport.findMany({
      where: { supersededAt: null, status: "SUCCEEDED" },
      select: { source: true, project: { select: { name: true } } },
    });
    const real = imports.filter((i) => i.project && !DEMO_PROJECT.test(i.project.name));
    return { real: real.length, niches: new Set(real.map((i) => i.project!.name)).size };
  }

  async function overview() {
    const h10 = await helium10();
    const base = connectionsOverview(env, { manualReady: { HELIUM10: h10.real > 0 } });
    const checks = await db.connectionCheck.findMany({ orderBy: [{ checkedAt: "desc" }, { id: "desc" }], take: 300 });
    const last = new Map<string, (typeof checks)[number]>();
    for (const c of checks) if (!last.has(c.key)) last.set(c.key, c);
    const since = new Date(clock().getTime() - 30 * 86_400_000);
    const violations = await db.swarmTask.findMany({
      where: { status: "FAILED", message: { contains: "Contrato de datos" }, finishedAt: { gte: since } },
      orderBy: { finishedAt: "desc" }, take: 20,
      select: { id: true, agentKey: true, message: true, finishedAt: true, missionId: true },
    });
    return { ...base, helium10: h10, lastCheck: Object.fromEntries(last), violations };
  }

  const deps = {
    transport, clock, now, metaGraphVersion: INTEL_POLICY.meta.graphApiVersion,
    anthropic: (e: Env) => probeAnthropic(e),
    voyage: async (e: Env) => {
      const embedder = createEmbedder({ ...e, EVOLVIX_MODE: "LIVE" });
      const [v] = await embedder.embed(["evolvix connection check"], "query");
      if (!v || v.length !== embedder.dimensions) throw new Error(`El modelo devolvió ${v?.length ?? 0} dimensiones; la memoria necesita ${embedder.dimensions}.`);
      return `Clave válida; el modelo ${embedder.model} devuelve ${v.length} dimensiones.`;
    },
  };

  async function record(r: ProbeResult, trigger: string) {
    // an unconfigured source was not checked: the room already lists what it lacks, nothing to store
    if (r.ok === null && r.detail.startsWith("Sin configurar")) return r;
    await db.connectionCheck.create({
      data: { key: r.key, ok: r.ok, mode: r.mode, detail: r.detail, latencyMs: r.latencyMs, checks: r.checks as unknown as Prisma.InputJsonValue, trigger, checkedAt: clock() },
    });
    return r;
  }

  async function probe(key: ConnectionKey, trigger: string): Promise<ProbeResult> {
    return record(await probeConnection(key, env, deps), trigger);
  }

  /** Every source that has an automatic check and is configured (the rest are reported without calling anything). */
  async function probeAll(trigger: string): Promise<ProbeResult[]> {
    return Promise.all(CONNECTIONS.filter((c) => c.probe).map((c) => probe(c.key, trigger)));
  }

  return { db, overview, probe, probeAll };
}
export type ConnectionsRuntime = ReturnType<typeof createConnectionsRuntime>;
