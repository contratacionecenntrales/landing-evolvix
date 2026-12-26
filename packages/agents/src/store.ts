import type { DepartmentAgent } from "./protocol.js";

export type RunStatus = "QUEUED" | "RUNNING" | "SUCCEEDED" | "FAILED";
/** Department agents plus the central orchestrator. */
export type RunAgentKind = DepartmentAgent | "JARVIS";

export interface NewRun {
  agent: RunAgentKind;
  /** Jarvis conversation the run belongs to (Command Center), if any. */
  conversationId?: string | null;
  parentRunId: string | null;
  task: string;
  input: unknown;
  mode: "LIVE" | "SANDBOX";
  model: string;
  policyVersion: string;
  projectId: string | null;
  productId: string | null;
  evaluationId: string | null;
  startedAt: Date;
}

export interface RunMessage {
  role: "user" | "assistant" | "tool";
  content: unknown;
  toolName?: string;
  createdAt: Date;
}

export interface RunFinish {
  status: Exclude<RunStatus, "RUNNING" | "QUEUED">;
  output?: unknown;
  error?: string;
  tokensIn: number;
  tokensOut: number;
  finishedAt: Date;
}

/** Persistence port for agent traces (Prisma implementation lives in @evolvix/db). */
export interface RunStore {
  createRun(run: NewRun): Promise<string>;
  addMessage(runId: string, message: RunMessage): Promise<void>;
  finishRun(runId: string, finish: RunFinish): Promise<void>;
  /**
   * Take a run that was queued beforehand (status QUEUED, created by the web or by Jarvis) and mark it
   * RUNNING with the runtime's own fields. Throws if the run is not QUEUED any more (already taken by
   * another worker, or swept as stale): a run is executed at most once.
   */
  claimRun?(runId: string, run: NewRun): Promise<void>;
}

export interface StoredRun extends NewRun {
  id: string;
  status: RunStatus;
  messages: RunMessage[];
  finish?: RunFinish;
}

/** In-memory store with deterministic ids (tests, demo, SANDBOX without DB). */
export class MemoryRunStore implements RunStore {
  readonly runs = new Map<string, StoredRun>();
  private seq = 0;

  async createRun(run: NewRun): Promise<string> {
    const id = `run_${String(++this.seq).padStart(4, "0")}`;
    this.runs.set(id, { ...run, id, status: "RUNNING", messages: [] });
    return id;
  }
  /** A QUEUED placeholder (what the web / Jarvis creates before the worker picks the run up). */
  async queueRun(run: NewRun): Promise<string> {
    const id = `run_${String(++this.seq).padStart(4, "0")}`;
    this.runs.set(id, { ...run, id, status: "QUEUED", messages: [] });
    return id;
  }
  async claimRun(runId: string, run: NewRun): Promise<void> {
    const r = this.get(runId);
    if (r.status !== "QUEUED") throw new Error(`run ${runId} is ${r.status}, not QUEUED`);
    this.runs.set(runId, { ...r, ...run, id: runId, status: "RUNNING" });
  }
  async addMessage(runId: string, message: RunMessage): Promise<void> {
    this.get(runId).messages.push(message);
  }
  async finishRun(runId: string, finish: RunFinish): Promise<void> {
    const r = this.get(runId);
    r.status = finish.status;
    r.finish = finish;
  }
  get(runId: string): StoredRun {
    const r = this.runs.get(runId);
    if (!r) throw new Error(`unknown run ${runId}`);
    return r;
  }
}

/**
 * Wrap a time source so successive timestamps strictly increase (1 ms apart at least):
 * trace messages written within the same millisecond keep their order in the database.
 */
export function monotonicClock(source: () => Date): () => Date {
  let last = -Infinity;
  return () => {
    const t = Math.max(source().getTime(), last + 1);
    last = t;
    return new Date(t);
  };
}
