import type { PrismaClient } from "@prisma/client";
import {
  AGENT_POLICY, AgentRuntime, createLlmProvider, monotonicClock, type AgentReport, type DepartmentAgent,
} from "@evolvix/agents";
import type { AgentDispatchPort, DelegatedReport, DelegateTask, JarvisEvent } from "@evolvix/jarvis";
import { OPS_POLICY, type OpsPolicy } from "@evolvix/ops";
import { AgentRunsRepo, RunNotQueuedError } from "./agent-runs.js";
import { getPrisma } from "./client.js";
import { DatasetsRepo } from "./datasets.js";
import { ImportsRepo } from "./imports.js";
import { JarvisDataRepo } from "./jarvis-data.js";
import { activeGatekeeperPolicy } from "./learning.js";

type Env = Record<string, string | undefined>;
type Progress = Awaited<ReturnType<AgentRunsRepo["progress"]>>[number];

export interface AgentRunRequest {
  agent: DepartmentAgent;
  objective: string;
  evaluationId: string;
  /** Jarvis turn that delegated the run (the run shows as its child). */
  parentRunId?: string | null;
}

export type DispatchMode = "queued" | "inline" | "created";
const TERMINAL = new Set(["SUCCEEDED", "FAILED", "CANCELLED"]);

/**
 * Composition root of the agent runs over Postgres (F9). `enqueue` creates the run as QUEUED and returns
 * its id at once. The run then executes:
 * - in the BullMQ worker (REDIS_URL, queue «agents»), or
 * - in this process, detached (no Redis).
 * Either way the trace lands in AgentRun/AgentMessage, which the pages and Jarvis read.
 * The runtime is the same deterministic tool loop as before; only this layer reads the clock.
 */
export function createAgentRuntime(opts: { db?: PrismaClient; env?: Env; clock?: () => Date; runner?: "web" | "worker" | "cli"; policy?: OpsPolicy } = {}) {
  const db = opts.db ?? getPrisma();
  const env = opts.env ?? process.env;
  const clock = opts.clock ?? (() => new Date());
  const runner = opts.runner ?? "web";
  const policy = opts.policy ?? OPS_POLICY;
  const repo = new AgentRunsRepo(db);
  const imports = new ImportsRepo(db);
  const data = new JarvisDataRepo(db, imports, new DatasetsRepo(db));
  const queued = Boolean(env.REDIS_URL) && runner === "web";

  /** Throws LlmNotConfiguredError before anything is queued (LIVE without model or credentials). */
  const llm = () => createLlmProvider(env);

  async function enqueue(req: AgentRunRequest): Promise<{ runId: string; mode: DispatchMode }> {
    const provider = llm();
    const gatekeeper = (await activeGatekeeperPolicy(db)).policy;
    const ctx = await data.agentContext(req.evaluationId, clock());
    if (!ctx) throw new Error(`Evaluación ${req.evaluationId} no encontrada.`);
    const runId = await repo.queueRun({
      agent: req.agent, parentRunId: req.parentRunId ?? null, task: req.objective,
      input: { objective: req.objective, queued: true },
      mode: provider.mode, model: provider.model, policyVersion: `${AGENT_POLICY.version}+${gatekeeper.version}`,
      projectId: ctx.projectId ?? null, productId: ctx.productId ?? null, evaluationId: req.evaluationId, startedAt: clock(),
    });
    return { runId, mode: await dispatch(runId) };
  }

  async function dispatch(runId: string): Promise<DispatchMode> {
    if (queued) {
      const { enqueueAgentRun } = await import("@evolvix/ops/bull");
      await enqueueAgentRun(env.REDIS_URL!, runId, policy);
      return "queued";
    }
    if (runner === "cli") return "created"; // the caller executes and waits
    void execute(runId).catch(() => undefined); // detached: execute records its own failures
    return "inline";
  }

  /**
   * Execute a QUEUED run: rebuild its context from the evaluation (candidate, niche keywords, the product's
   * active datasets, which the launcher saved before queueing) and run the agent on that row.
   */
  async function execute(runId: string): Promise<{ runId: string; status: string; skipped?: boolean }> {
    const row = await db.agentRun.findUnique({ where: { id: runId }, select: { id: true, agent: true, status: true, task: true, evaluationId: true, parentRunId: true } });
    if (!row) throw new Error(`Ejecución ${runId} no encontrada.`);
    if (row.status !== "QUEUED") return { runId, status: row.status, skipped: true };
    try {
      const ctx = row.evaluationId ? await data.agentContext(row.evaluationId, clock()) : null;
      if (!ctx) {
        await repo.failRun(runId, `Evaluación ${row.evaluationId ?? "—"} no encontrada.`, clock());
        return { runId, status: "FAILED" };
      }
      const runtime = new AgentRuntime({ llm: llm(), store: repo, clock: monotonicClock(clock), gatekeeper: (await activeGatekeeperPolicy(db)).policy });
      const parent = row.parentRunId ? { runId: row.parentRunId, depth: 0 } : undefined;
      const r = await runtime.run({ agent: row.agent as DepartmentAgent, objective: row.task, context: ctx }, parent, { runId });
      return { runId, status: r.status };
    } catch (e) {
      if (e instanceof RunNotQueuedError) return { runId, status: "SKIPPED", skipped: true };
      const msg = e instanceof Error ? e.message : String(e);
      await repo.failRun(runId, msg, clock()).catch(() => false);
      return { runId, status: "FAILED" };
    }
  }

  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

  /** Poll the runs until all finish or the timeout passes; `onTick` sees every read (progress streaming). */
  async function wait(runIds: string[], o: { timeoutMs?: number; pollMs?: number; onTick?: (rows: Progress[]) => void } = {}): Promise<{ rows: Progress[]; timedOut: boolean }> {
    const timeoutMs = o.timeoutMs ?? policy.agents.delegationTimeoutMs;
    const pollMs = o.pollMs ?? policy.agents.pollMs;
    const deadline = clock().getTime() + timeoutMs;
    for (;;) {
      const rows = await repo.progress(runIds);
      o.onTick?.(rows);
      if (rows.length === runIds.length && rows.every((r) => TERMINAL.has(r.status))) return { rows, timedOut: false };
      if (clock().getTime() >= deadline) return { rows, timedOut: true };
      await sleep(pollMs);
    }
  }

  /** Jarvis delegation through the queue: child runs of the turn, progress streamed from the database. */
  const jarvisDispatch: AgentDispatchPort = {
    async dispatch(tasks: DelegateTask[], parentRunId: string, emit: (e: JarvisEvent) => void): Promise<DelegatedReport[]> {
      const slots = await Promise.all(tasks.map(async (t) => {
        try {
          const { runId } = await enqueue({ ...t, parentRunId });
          emit({ type: "agent.started", runId, parentRunId, agent: t.agent, objective: t.objective });
          return { task: t, runId, error: null as string | null };
        } catch (e) {
          return { task: t, runId: "", error: e instanceof Error ? e.message : String(e) };
        }
      }));
      const ids = slots.filter((s) => s.runId).map((s) => s.runId);
      const seenTools = new Map<string, number>();
      const finished = new Set<string>();
      const { rows, timedOut } = ids.length ? await wait(ids, {
        onTick: (rs) => {
          for (const r of rs) {
            const tools = r.messages.filter((m) => m.toolName !== "submit_report");
            for (const m of tools.slice(seenTools.get(r.id) ?? 0)) {
              emit({ type: "agent.tool", runId: r.id, agent: r.agent as DepartmentAgent, name: m.toolName ?? "?", ok: (m.content as { error?: string } | null)?.error === undefined });
            }
            seenTools.set(r.id, tools.length);
            if (TERMINAL.has(r.status) && !finished.has(r.id)) {
              finished.add(r.id);
              const rep = r.output as AgentReport | null;
              emit({ type: "agent.finished", runId: r.id, agent: r.agent as DepartmentAgent, status: r.status === "SUCCEEDED" ? "SUCCEEDED" : "FAILED", recommendation: rep?.recommendation ?? null, summary: rep?.summary ?? null, error: r.error });
            }
          }
        },
      }) : { rows: [] as Progress[], timedOut: false };
      const byId = new Map(rows.map((r) => [r.id, r]));
      return slots.map((s): DelegatedReport => {
        const failed = (error: string): DelegatedReport => ({ agent: s.task.agent, runId: s.runId, evaluationId: s.task.evaluationId, status: "FAILED", recommendation: null, confidence: null, summary: null, report: null, error, consultations: [] });
        if (!s.runId) return failed(s.error ?? "No se pudo encolar.");
        const r = byId.get(s.runId);
        if (!r || !TERMINAL.has(r.status)) {
          return failed(timedOut ? `Sigue en la cola tras ${Math.round(policy.agents.delegationTimeoutMs / 60_000)} min: el informe aparecerá en /agentes/${s.runId}.` : "Ejecución no encontrada.");
        }
        const report = r.status === "SUCCEEDED" ? (r.output as AgentReport | null) : null;
        return {
          agent: s.task.agent, runId: s.runId, evaluationId: s.task.evaluationId, status: report ? "SUCCEEDED" : "FAILED",
          recommendation: report?.recommendation ?? null, confidence: report?.confidence ?? null, summary: report?.summary ?? null,
          report, error: report ? null : (r.error ?? "Sin informe."),
          consultations: r.children.map((c) => ({ agent: c.agent as DepartmentAgent, runId: c.id, recommendation: (c.output as AgentReport | null)?.recommendation ?? null })),
        };
      });
    },
  };

  /** Relaunch a finished run (same agent, task and evaluation) as a new queued run. */
  async function retry(runId: string) {
    const row = await db.agentRun.findUnique({ where: { id: runId }, select: { agent: true, task: true, evaluationId: true, status: true } });
    if (!row || row.agent === "JARVIS" || !row.evaluationId) throw new Error("Esta ejecución no se puede reintentar.");
    if (!TERMINAL.has(row.status)) throw new Error("La ejecución sigue en curso.");
    return enqueue({ agent: row.agent as DepartmentAgent, objective: row.task, evaluationId: row.evaluationId });
  }

  const sweepStale = () => repo.sweepStale(clock(), policy.agents);

  return { db, repo, mode: queued ? ("queued" as const) : ("inline" as const), enqueue, execute, wait, retry, sweepStale, jarvisDispatch };
}
export type AgentRuntimeHandle = ReturnType<typeof createAgentRuntime>;
