import { llmVendor } from "@evolvix/agents";
/**
 * F12 · Puesta en marcha over the database: gathers the facts for `assessPreflight` and `goLivePlan` (pure, in
 * @evolvix/ops). Reads only; secrets are reduced to lengths and booleans here and never leave this function.
 */
import { existsSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { assessPreflight, connectionsOverview, GOLIVE_POLICY, goLivePlan, readinessOverview, type PreflightFacts, type ReadinessResult } from "@evolvix/ops";
import type { PrismaClient } from "@prisma/client";
import { getPrisma } from "./client.js";

type Env = Record<string, string | undefined>;
const len = (v: string | undefined) => (v ?? "").trim().length;

/** Migration folders shipped with the code: searched upward from the working directory (repo or Docker image). */
export function findMigrationsDir(start = process.cwd()): string | null {
  let dir = start;
  for (let i = 0; i < 6; i++) {
    for (const rel of ["packages/db/prisma/migrations", "prisma/migrations"]) {
      const p = join(dir, rel);
      if (existsSync(p)) return p;
    }
    const up = dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  return null;
}

export function createGoLiveRuntime(opts: { db?: PrismaClient; env?: Env; migrationsDir?: string | null; pingRedis?: (url: string) => Promise<{ reachable: boolean; error?: string }> } = {}) {
  const db = opts.db ?? getPrisma();
  const env = opts.env ?? process.env;
  const mode = env.EVOLVIX_MODE === "LIVE" ? "LIVE" : "SANDBOX";

  async function database(): Promise<PreflightFacts["database"]> {
    try {
      await db.$queryRawUnsafe("SELECT 1");
    } catch (e) {
      return { reachable: false, error: e instanceof Error ? (e.message.split("\n").map((l) => l.trim()).filter((l) => l && !/^Invalid `/.test(l)).at(-1) ?? "error")!.slice(0, 160).replace(/postgres(ql)?:\/\/\S+/g, "postgresql://…") : "error", pendingMigrations: [], failedMigrations: [], vector: false };
    }
    const vector = ((await db.$queryRawUnsafe<Array<{ n: number }>>("SELECT count(*)::int AS n FROM pg_extension WHERE extname = 'vector'"))[0]?.n ?? 0) > 0;
    let applied: Array<{ migration_name: string; finished_at: Date | null; rolled_back_at: Date | null }> = [];
    try {
      applied = await db.$queryRawUnsafe("SELECT migration_name, finished_at, rolled_back_at FROM _prisma_migrations");
    } catch { /* no table: nothing applied yet */ }
    const done = new Set(applied.filter((m) => m.finished_at && !m.rolled_back_at).map((m) => m.migration_name));
    const failedMigrations = applied.filter((m) => !m.finished_at && !m.rolled_back_at).map((m) => m.migration_name);
    const dir = opts.migrationsDir === undefined ? findMigrationsDir() : opts.migrationsDir;
    const shipped = dir ? readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort() : [];
    return { reachable: true, vector, failedMigrations, pendingMigrations: shipped.filter((m) => !done.has(m)) };
  }

  async function preflightFacts(): Promise<PreflightFacts> {
    const redisUrl = env.REDIS_URL?.trim();
    const ping = opts.pingRedis ?? (async (u: string) => (await import("@evolvix/ops/bull")).pingRedis(u));
    const [database_, redis] = await Promise.all([database(), redisUrl ? ping(redisUrl) : Promise.resolve({ reachable: false })]);
    return {
      mode, database: database_,
      redis: { configured: Boolean(redisUrl), ...redis },
      access: { passwordLength: len(env.EVOLVIX_ACCESS_PASSWORD), secretLength: len(env.EVOLVIX_SESSION_SECRET) },
      llm: vendorFacts(env),
      embeddings: { configured: (len(env.OPENAI_API_KEY) > 0 || len(env.VOYAGE_API_KEY) > 0) && len(env.EVOLVIX_EMBEDDING_MODEL) > 0 },
      publicUrl: (env.EVOLVIX_PUBLIC_URL || env.RENDER_EXTERNAL_URL)?.trim() || null,
      demoData: { launches: database_.reachable ? await db.launchOutcome.count({ where: { source: "SANDBOX" } }).catch(() => 0) : 0 },
    };
  }

  async function preflight() {
    return assessPreflight(await preflightFacts());
  }

  /** Real (non-demo) projects, oldest first: the first real niche is the one the route follows. */
  async function realProjects() {
    const all = await db.researchProject.findMany({ orderBy: { createdAt: "asc" }, select: { id: true, name: true } });
    return all.filter((p) => !GOLIVE_POLICY.demoProject.test(p.name));
  }

  async function plan() {
    const pre = await preflight();
    if (!pre.checks.find((c) => c.key === "database" && c.level === "OK") || pre.checks.some((c) => c.key === "migrations" && c.level === "BLOCK")) {
      return { preflight: pre, ...goLivePlan({ preflight: pre, connections: { ready: [], live: [] }, readiness: { verified: 0, total: 9, mismatches: [], checked: 0 }, niche: null, evaluation: null, agentsRun: 0, decision: null, launch: null, outcomes: 0 }) };
    }
    const projects = await realProjects();
    const ids = projects.map((p) => p.id);
    const xray = await db.dataImport.findMany({ where: { projectId: { in: ids }, source: "HELIUM10_XRAY", supersededAt: null, status: "SUCCEEDED" }, select: { projectId: true } });
    const withXray = new Set(xray.map((x) => x.projectId));
    const nicheRow = projects.find((p) => withXray.has(p.id)) ?? projects[0] ?? null;

    const products = await db.product.findMany({ where: { projectId: { in: ids } }, select: { id: true, name: true } });
    const pids = products.map((p) => p.id);
    const names = new Map(products.map((p) => [p.id, p.name]));
    const [evaluation, agentsRun, decision, launch, outcomes, readinessRows] = await Promise.all([
      db.gatekeeperEvaluation.findFirst({ where: { productId: { in: pids } }, orderBy: { evaluatedAt: "desc" }, select: { id: true, productId: true, verdict: true } }),
      db.agentRun.count({ where: { status: "SUCCEEDED", OR: [{ projectId: { in: ids } }, { productId: { in: pids } }] } }),
      db.decision.findFirst({ where: { productId: { in: pids } }, orderBy: { decidedAt: "desc" }, select: { type: true } }),
      db.launchTracking.findFirst({ where: { productId: { in: pids } }, orderBy: { createdAt: "asc" }, select: { id: true, productId: true, marketplace: true } }),
      db.launchOutcome.count({ where: { productId: { in: pids } } }),
      db.readinessCheck.findMany({ orderBy: [{ checkedAt: "desc" }, { id: "desc" }], take: 300, select: { key: true, status: true, production: true } }),
    ]);
    const readings = launch ? await db.salesReading.count({ where: { trackingId: launch.id } }) : 0;
    const lastReadiness = new Map<string, ReadinessResult>();
    for (const r of readinessRows) if (!lastReadiness.has(r.key)) lastReadiness.set(r.key, { key: r.key, status: r.status, production: r.production } as ReadinessResult);
    const ro = readinessOverview([...lastReadiness.values()]);
    const conns = connectionsOverview(env, { manualReady: { HELIUM10: withXray.size > 0 } });

    const result = goLivePlan({
      preflight: pre,
      connections: { ready: conns.connections.filter((c) => c.state === "READY").map((c) => c.key), live: conns.connections.filter((c) => c.live).map((c) => c.key) },
      readiness: { verified: ro.verified, total: ro.total, mismatches: ro.mismatches, checked: ro.rows.filter((r) => r.result).length },
      niche: nicheRow ? { id: nicheRow.id, name: nicheRow.name, hasXray: withXray.has(nicheRow.id) } : null,
      evaluation: evaluation ? { id: evaluation.id, productName: names.get(evaluation.productId) ?? "—", verdict: evaluation.verdict } : null,
      agentsRun,
      decision: decision ? { decision: decision.type } : null,
      launch: launch ? { productName: names.get(launch.productId) ?? "—", marketplace: launch.marketplace, readings } : null,
      outcomes,
    });
    return { preflight: pre, ...result };
  }

  return { preflight, preflightFacts, plan };
}
export type GoLiveRuntime = ReturnType<typeof createGoLiveRuntime>;

/** LLM facts for the vendor in use (OpenAI by default; Claude with EVOLVIX_LLM_PROVIDER=anthropic). Lengths only, never values. */
function vendorFacts(env: Record<string, string | undefined>): { model: boolean; credentials: boolean; vendor: "openai" | "anthropic" } {
  let vendor: "openai" | "anthropic" = "openai";
  try { vendor = llmVendor(env); } catch { vendor = "openai"; }
  const has = (k: string) => (env[k]?.length ?? 0) > 0;
  return { vendor, model: has("EVOLVIX_LLM_MODEL"), credentials: vendor === "openai" ? has("OPENAI_API_KEY") : has("ANTHROPIC_API_KEY") || has("ANTHROPIC_AUTH_TOKEN") };
}
