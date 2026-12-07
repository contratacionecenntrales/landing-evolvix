import type { AgentKind, Prisma, PrismaClient } from "@prisma/client";
import type { NewRun, RunFinish, RunMessage, RunStore } from "@evolvix/agents";
import type { DecisionProposal, JarvisTurnResult } from "@evolvix/jarvis";
import type { ProductBrief } from "@evolvix/intelligence";

type LaunchedMission = JarvisTurnResult["launched"][number];

const json = (v: unknown) => v as Prisma.InputJsonValue;

/** Prisma-backed trace store for the agent runtime (AgentRun + AgentMessage). */
export class AgentRunsRepo implements RunStore {
  constructor(private readonly db: PrismaClient) {}

  async createRun(run: NewRun): Promise<string> {
    const r = await this.db.agentRun.create({
      data: {
        agent: run.agent as AgentKind, parentRunId: run.parentRunId, conversationId: run.conversationId ?? null, productId: run.productId, projectId: run.projectId,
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
        parent: { select: { id: true, agent: true } },
        children: { orderBy: { startedAt: "asc" }, include: withTrace },
      },
    });
  }

  /** Jarvis turns of a conversation, oldest first (Command Center transcript + model history). */
  async conversation(conversationId: string) {
    const turns = await this.db.agentRun.findMany({
      where: { agent: "JARVIS", conversationId },
      orderBy: [{ startedAt: "asc" }, { id: "asc" }],
      select: {
        id: true, task: true, status: true, startedAt: true, finishedAt: true, error: true, output: true, mode: true, model: true,
        children: {
          orderBy: { startedAt: "asc" },
          select: {
            id: true, agent: true, status: true, output: true, error: true,
            _count: { select: { messages: { where: { role: "tool", NOT: { toolName: "submit_report" } } }, children: true } },
          },
        },
      },
    });
    return turns.map((t) => {
      const out = (t.output ?? {}) as { answer?: string; proposals?: DecisionProposal[]; briefs?: ProductBrief[]; missions?: LaunchedMission[] };
      return {
        runId: t.id, message: t.task, status: t.status, startedAt: t.startedAt, finishedAt: t.finishedAt, error: t.error,
        mode: t.mode, model: t.model, answer: out.answer ?? "", proposals: out.proposals ?? [], briefs: out.briefs ?? [], missions: out.missions ?? [],
        agents: t.children.map((c) => {
          const report = c.output as { recommendation?: string; summary?: string } | null;
          return {
            runId: c.id, agent: c.agent, status: c.status, recommendation: report?.recommendation ?? null, summary: report?.summary ?? null,
            error: c.error, tools: c._count.messages, consultations: c._count.children,
          };
        }),
      };
    });
  }

  /** Recent conversations: id, first message and last activity. */
  async conversations(limit = 10) {
    const turns = await this.db.agentRun.findMany({
      where: { agent: "JARVIS", conversationId: { not: null } },
      orderBy: { startedAt: "desc" },
      take: 300,
      select: { conversationId: true, task: true, startedAt: true },
    });
    const byId = new Map<string, { conversationId: string; firstMessage: string; lastAt: Date; turns: number }>();
    for (const t of turns) {
      const c = byId.get(t.conversationId!);
      if (!c) byId.set(t.conversationId!, { conversationId: t.conversationId!, firstMessage: t.task, lastAt: t.startedAt, turns: 1 });
      else { c.firstMessage = t.task; c.turns++; }
    }
    return [...byId.values()].slice(0, limit);
  }

  /** Latest Jarvis proposal per evaluation (from successful turns). */
  async latestProposals(limit = 100) {
    const turns = await this.db.agentRun.findMany({
      where: { agent: "JARVIS", status: "SUCCEEDED" },
      orderBy: { startedAt: "desc" },
      take: limit,
      select: { id: true, startedAt: true, output: true },
    });
    const out = new Map<string, DecisionProposal & { runId: string; proposedAt: Date }>();
    for (const t of turns) {
      for (const p of ((t.output as { proposals?: DecisionProposal[] } | null)?.proposals ?? [])) {
        if (!out.has(p.evaluationId)) out.set(p.evaluationId, { ...p, runId: t.id, proposedAt: t.startedAt });
      }
    }
    return out;
  }
}
