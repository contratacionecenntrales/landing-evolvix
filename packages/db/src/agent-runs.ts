import type { AgentKind, Prisma, PrismaClient } from "@prisma/client";
import type { NewRun, RunFinish, RunMessage, RunStore } from "@evolvix/agents";

const json = (v: unknown) => v as Prisma.InputJsonValue;

/** Prisma-backed trace store for the agent runtime (AgentRun + AgentMessage). */
export class AgentRunsRepo implements RunStore {
  constructor(private readonly db: PrismaClient) {}

  async createRun(run: NewRun): Promise<string> {
    const r = await this.db.agentRun.create({
      data: {
        agent: run.agent as AgentKind, parentRunId: run.parentRunId, productId: run.productId, projectId: run.projectId,
        evaluationId: run.evaluationId, status: "RUNNING", task: run.task, mode: run.mode, model: run.model,
        policyVersion: run.policyVersion, input: json(run.input), startedAt: run.startedAt,
      },
      select: { id: true },
    });
    return r.id;
  }

  async addMessage(runId: string, m: RunMessage): Promise<void> {
    await this.db.agentMessage.create({
      data: { runId, role: m.role, content: json(m.content), toolName: m.toolName ?? null, createdAt: m.createdAt },
    });
  }

  async finishRun(runId: string, f: RunFinish): Promise<void> {
    await this.db.agentRun.update({
      where: { id: runId },
      data: {
        status: f.status, output: f.output === undefined ? undefined : json(f.output), error: f.error ?? null,
        tokensIn: f.tokensIn, tokensOut: f.tokensOut, finishedAt: f.finishedAt,
      },
    });
  }

  /** Top-level runs (consultations are shown inside their parent). */
  list(opts: { projectId?: string; evaluationId?: string; limit?: number } = {}) {
    return this.db.agentRun.findMany({
      where: { parentRunId: null, ...(opts.projectId ? { projectId: opts.projectId } : {}), ...(opts.evaluationId ? { evaluationId: opts.evaluationId } : {}) },
      orderBy: { startedAt: "desc" },
      take: opts.limit ?? 50,
      select: {
        id: true, agent: true, status: true, task: true, mode: true, model: true, startedAt: true, finishedAt: true,
        error: true, output: true, projectId: true, evaluationId: true,
        project: { select: { name: true } }, product: { select: { name: true } },
        _count: { select: { children: true, messages: true } },
      },
    });
  }

  /** A run with its ordered trace and its child (consultation) runs with their traces. */
  get(id: string) {
    const withTrace = { messages: { orderBy: [{ createdAt: "asc" as const }, { id: "asc" as const }] } };
    return this.db.agentRun.findUnique({
      where: { id },
      include: {
        ...withTrace,
        project: { select: { id: true, name: true } },
        product: { select: { id: true, name: true } },
        children: { orderBy: { startedAt: "asc" }, include: withTrace },
      },
    });
  }
}
