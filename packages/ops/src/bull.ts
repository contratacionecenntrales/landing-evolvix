import { Queue, Worker, type ConnectionOptions, type Job } from "bullmq";
import { OPS_POLICY, type OpsPolicy } from "./policy.js";
import { queueConcurrency } from "./capacity.js";
import { jobHandlers, type EnqueueResult, type JobName, type JobPayloads, type JobQueue } from "./queue.js";
import type { OpsService } from "./service.js";

export const OPS_QUEUE = "ops";

export function redisConnection(url: string): ConnectionOptions {
  const u = new URL(url);
  return {
    host: u.hostname, port: Number(u.port || 6379),
    ...(u.username ? { username: decodeURIComponent(u.username) } : {}),
    ...(u.password ? { password: decodeURIComponent(u.password) } : {}),
    ...(u.pathname.length > 1 ? { db: Number(u.pathname.slice(1)) } : {}),
    ...(u.protocol === "rediss:" ? { tls: {} } : {}),
    // Required by BullMQ workers (blocking commands).
    maxRetriesPerRequest: null,
  };
}

/** Producer side (web app, CLI): jobs go to Redis and a worker runs them. */
export class BullQueue implements JobQueue {
  readonly mode = "bullmq" as const;
  readonly queue: Queue;

  constructor(redisUrl: string, private readonly policy: OpsPolicy = OPS_POLICY) {
    this.queue = new Queue(OPS_QUEUE, { connection: redisConnection(redisUrl), prefix: policy.queue.prefix });
  }

  async enqueue<N extends JobName>(name: N, payload: JobPayloads[N]): Promise<EnqueueResult<N>> {
    const q = this.policy.queue;
    const job = await this.queue.add(name, payload, {
      attempts: q.attempts, backoff: { type: "exponential", delay: q.backoffMs },
      removeOnComplete: q.keepCompleted, removeOnFail: q.keepFailed,
    });
    return { mode: "queued", jobId: job.id ?? "" };
  }

  /** Repeatable jobs (BullMQ job schedulers, idempotent upsert by id). */
  async registerSchedules(): Promise<Array<{ id: string; pattern: string; tz: string }>> {
    const s = this.policy.schedule;
    const defs: Array<{ id: string; pattern: string; name: JobName; data: JobPayloads[JobName] }> = [
      { id: "daily-briefing", pattern: s.briefingCron, name: "daily-briefing", data: { trigger: "schedule" } },
      { id: "marketplace-sync", pattern: s.syncCron, name: "marketplace-sync", data: { trigger: "schedule" } },
      { id: "market-study", pattern: s.studyCron, name: "market-study", data: { trigger: "schedule" } },
      { id: "portfolio-watch", pattern: s.portfolioWatchCron, name: "portfolio-watch", data: { trigger: "schedule" } },
      { id: "launch-sales", pattern: s.launchSalesCron, name: "launch-sales", data: { trigger: "schedule" } },
    ];
    for (const d of defs) {
      await this.queue.upsertJobScheduler(d.id, { pattern: d.pattern, tz: s.timezone }, {
        name: d.name, data: d.data,
        opts: { attempts: this.policy.queue.attempts, backoff: { type: "exponential", delay: this.policy.queue.backoffMs },
          removeOnComplete: this.policy.queue.keepCompleted, removeOnFail: this.policy.queue.keepFailed },
      });
    }
    return defs.map((d) => ({ id: d.id, pattern: d.pattern, tz: s.timezone }));
  }

  async counts() {
    return this.queue.getJobCounts("waiting", "active", "delayed", "completed", "failed");
  }

  async schedulers() {
    return (await this.queue.getJobSchedulers()).map((j) => ({ id: j.key, pattern: j.pattern ?? null, tz: j.tz ?? null, next: j.next ?? null }));
  }

  async close(): Promise<void> { await this.queue.close(); }
}

/** Consumer side (apps/worker). */
/** Jobs at once per queue: the capacity plan's EVOLVIX_CONCURRENCY_* (set for the server) or the policy's defaults. */
export function lanes(policy: OpsPolicy = OPS_POLICY) {
  return queueConcurrency(process.env, { agents: policy.agents.concurrency, swarm: 2, portfolio: 1, ops: policy.queue.concurrency });
}

export function startWorker(redisUrl: string, ops: OpsService, policy: OpsPolicy = OPS_POLICY, log: (m: string) => void = console.log): Worker {
  const handlers = jobHandlers(ops);
  const worker = new Worker(OPS_QUEUE, async (job: Job) => {
    const handler = handlers[job.name as JobName] as ((p: unknown) => Promise<unknown>) | undefined;
    if (!handler) throw new Error(`Trabajo desconocido: ${job.name}`);
    return handler(job.data);
  }, { connection: redisConnection(redisUrl), prefix: policy.queue.prefix, concurrency: lanes(policy).ops });
  worker.on("completed", (job) => log(`✓ ${job.name} #${job.id}`));
  worker.on("failed", (job, err) => log(`✗ ${job?.name} #${job?.id}: ${err.message}`));
  return worker;
}

// ─── Swarm missions (F6): their own queue, so a long mission never delays syncs or the briefing ──
export const SWARM_QUEUE = "swarm";
export const SWARM_JOB = "swarm-mission";

/** Producer: the mission already exists (created by the web/CLI); the worker runs it. */
export async function enqueueSwarmMission(redisUrl: string, missionId: string, policy: OpsPolicy = OPS_POLICY): Promise<string> {
  const queue = new Queue(SWARM_QUEUE, { connection: redisConnection(redisUrl), prefix: policy.queue.prefix });
  try {
    // no automatic retries: a mission re-run would duplicate its events; the CEO relaunches it
    const job = await queue.add(SWARM_JOB, { missionId }, { jobId: `mission-${missionId}`, attempts: 1, removeOnComplete: policy.queue.keepCompleted, removeOnFail: policy.queue.keepFailed });
    return job.id ?? "";
  } finally {
    await queue.close();
  }
}

/** Consumer (apps/worker): runs missions with the given runner (SwarmEngine.run over Postgres). */
export function startSwarmWorker(redisUrl: string, run: (missionId: string) => Promise<unknown>, policy: OpsPolicy = OPS_POLICY, log: (m: string) => void = console.log): Worker {
  const worker = new Worker(SWARM_QUEUE, async (job: Job<{ missionId: string }>) => run(job.data.missionId),
    { connection: redisConnection(redisUrl), prefix: policy.queue.prefix, concurrency: lanes(policy).swarm });
  worker.on("completed", (job) => log(`✓ ${job.name} ${job.data.missionId}`));
  worker.on("failed", (job, err) => log(`✗ ${job?.name} ${job?.data.missionId}: ${err.message}`));
  return worker;
}

// ─── Bulk analysis (F7): its own queue, so a 2,000-candidate run never delays syncs or missions ──
export const PORTFOLIO_QUEUE = "portfolio";
export const PORTFOLIO_JOB = "portfolio-run";

/** Producer: the run already exists with its candidates (created by the web/CLI); the worker evaluates it. */
export async function enqueuePortfolioRun(redisUrl: string, runId: string, policy: OpsPolicy = OPS_POLICY): Promise<string> {
  const queue = new Queue(PORTFOLIO_QUEUE, { connection: redisConnection(redisUrl), prefix: policy.queue.prefix });
  try {
    // deterministic and idempotent (it overwrites its own result), but one attempt keeps failures visible to the CEO
    const job = await queue.add(PORTFOLIO_JOB, { runId }, { jobId: `portfolio-${runId}`, attempts: 1, removeOnComplete: policy.queue.keepCompleted, removeOnFail: policy.queue.keepFailed });
    return job.id ?? "";
  } finally {
    await queue.close();
  }
}

export function startPortfolioWorker(redisUrl: string, run: (runId: string) => Promise<unknown>, policy: OpsPolicy = OPS_POLICY, log: (m: string) => void = console.log): Worker {
  const worker = new Worker(PORTFOLIO_QUEUE, async (job: Job<{ runId: string }>) => run(job.data.runId),
    { connection: redisConnection(redisUrl), prefix: policy.queue.prefix, concurrency: lanes(policy).portfolio });
  worker.on("completed", (job) => log(`✓ ${job.name} ${job.data.runId}`));
  worker.on("failed", (job, err) => log(`✗ ${job?.name} ${job?.data.runId}: ${err.message}`));
  return worker;
}

// ─── Agent runs (F9): their own queue, so the web and Jarvis never run agents in the request ──
export const AGENTS_QUEUE = "agents";
export const AGENT_JOB = "agent-run";

/** Producer: the run already exists as QUEUED (created by the web or by a Jarvis turn); the worker executes it. */
export async function enqueueAgentRun(redisUrl: string, runId: string, policy: OpsPolicy = OPS_POLICY): Promise<string> {
  const queue = new Queue(AGENTS_QUEUE, { connection: redisConnection(redisUrl), prefix: policy.queue.prefix });
  try {
    // one attempt: a retried run would repeat LLM calls and could act twice; the CEO relaunches it (button «Reintentar»)
    const job = await queue.add(AGENT_JOB, { runId }, { jobId: `agent-${runId}`, attempts: 1, removeOnComplete: policy.queue.keepCompleted, removeOnFail: policy.queue.keepFailed });
    return job.id ?? "";
  } finally {
    await queue.close();
  }
}

/** Consumer (apps/worker): executes queued agent runs (claim → tool loop → report) over Postgres. */
export function startAgentWorker(redisUrl: string, run: (runId: string) => Promise<unknown>, policy: OpsPolicy = OPS_POLICY, log: (m: string) => void = console.log): Worker {
  const worker = new Worker(AGENTS_QUEUE, async (job: Job<{ runId: string }>) => run(job.data.runId),
    { connection: redisConnection(redisUrl), prefix: policy.queue.prefix, concurrency: lanes(policy).agents });
  worker.on("completed", (job) => log(`✓ ${job.name} ${job.data.runId}`));
  worker.on("failed", (job, err) => log(`✗ ${job?.name} ${job?.data.runId}: ${err.message}`));
  return worker;
}

/** A handle on the agents queue (job counts for the Operations page; tests clean it up). Close it after use. */
export function agentQueue(redisUrl: string, policy: OpsPolicy = OPS_POLICY): Queue {
  return new Queue(AGENTS_QUEUE, { connection: redisConnection(redisUrl), prefix: policy.queue.prefix });
}

/** Preflight: does Redis answer? A throwaway queue client pings it once (bounded), then closes. */
export async function pingRedis(redisUrl: string, timeoutMs = 3000): Promise<{ reachable: boolean; error?: string }> {
  const queue = new Queue(`${OPS_QUEUE}-preflight`, { connection: { ...redisConnection(redisUrl), maxRetriesPerRequest: 1, retryStrategy: () => null, connectTimeout: timeoutMs, lazyConnect: false } as ConnectionOptions });
  queue.on("error", () => undefined);
  try {
    const client = await Promise.race([queue.client, new Promise<never>((_, rej) => setTimeout(() => rej(new Error("sin respuesta")), timeoutMs))]);
    const pong = await Promise.race([(client as unknown as { ping(): Promise<string> }).ping(), new Promise<never>((_, rej) => setTimeout(() => rej(new Error("sin respuesta")), timeoutMs))]);
    return pong === "PONG" ? { reachable: true } : { reachable: false, error: `respuesta inesperada` };
  } catch (e) {
    return { reachable: false, error: e instanceof Error ? e.message.replace(/redis:\/\/[^\s]*/g, "redis://…") : "error" };
  } finally {
    await queue.close().catch(() => undefined);
  }
}
