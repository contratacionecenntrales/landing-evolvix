import {
  AGENT_POLICY, AgentRuntime, toInputSchema,
  type AgentPolicy, type DepartmentAgent, type LlmProvider, type MessageParam, type RunStore, type ToolSpec,
} from "@evolvix/agents";
import { DEFAULT_POLICY, type GatekeeperPolicy } from "@evolvix/gatekeeper";
import { AGENT_NAME } from "./briefing.js";
import { EventChannel } from "./channel.js";
import type { JarvisData } from "./data.js";
import { isoDate } from "./format.js";
import { routeMessage, type RoutedMessage } from "./intent.js";
import type { JarvisLlm } from "./llm.js";
import type { JarvisMemory, MemoryHit } from "./memory.js";
import { JARVIS_POLICY, type JarvisPolicy } from "./policy.js";
import { JARVIS_SYSTEM_PROMPT } from "./prompt.js";
import type { DecisionProposal } from "./proposals.js";
import { DECISION_LABEL, REC_LABEL } from "./sandbox.js";
import type { ProductBrief } from "@evolvix/intelligence";
import type { MissionPort } from "./supply.js";
import { JARVIS_TOOLS, runJarvisTool, type DelegatedReport, type DelegateTask, type Focus, type JarvisToolEnv } from "./tools.js";

export interface JarvisDeps {
  llm: JarvisLlm;
  /** Model provider for the department agents Jarvis delegates to. */
  agentLlm: LlmProvider;
  store: RunStore;
  data: JarvisData;
  memory: JarvisMemory;
  /** Injected clock (the core never reads the system clock). */
  clock: () => Date;
  policy?: JarvisPolicy;
  agentPolicy?: AgentPolicy;
  gatekeeper?: GatekeeperPolicy;
  /** Swarm port (launch_mission, swarm_status). */
  missions?: MissionPort | null;
  /**
   * Agent dispatch port (F9). When set, delegations are queued as runs (children of the turn) and
   * executed by the job worker; the port waits for them and streams their progress. Without it the
   * agents run in this process (tests, demo, web without Redis).
   */
  agentDispatch?: AgentDispatchPort | null;
}

/** Queue delegated tasks as child runs of a Jarvis turn and wait for their reports. */
export interface AgentDispatchPort {
  dispatch(tasks: DelegateTask[], parentRunId: string, emit: (e: JarvisEvent) => void): Promise<DelegatedReport[]>;
}

export interface JarvisTurnInput {
  message: string;
  conversationId: string;
  focusEvaluationId?: string | null;
  /** Previous turns of the conversation (oldest first), replayed as plain text. */
  history?: Array<{ role: "user" | "assistant"; text: string }>;
}

/** Streamed to the Command Center while Jarvis and its agents work. */
export type JarvisEvent =
  | { type: "turn.started"; runId: string; conversationId: string; mode: "LIVE" | "SANDBOX"; model: string; focus: Focus | null; routing: RoutedMessage }
  | { type: "text"; delta: string }
  | { type: "tool.started"; toolUseId: string; name: string; input: unknown }
  | { type: "tool.finished"; toolUseId: string; name: string; ok: boolean; preview: string }
  | { type: "agent.started"; runId: string; parentRunId: string | null; agent: DepartmentAgent; objective: string }
  | { type: "agent.tool"; runId: string; agent: DepartmentAgent; name: string; ok: boolean }
  | { type: "agent.finished"; runId: string; agent: DepartmentAgent; status: "SUCCEEDED" | "FAILED"; recommendation: string | null; summary: string | null; error: string | null }
  | { type: "proposal"; proposal: DecisionProposal }
  | { type: "manager.brief"; brief: ProductBrief }
  | { type: "mission.launched"; missionId: string; query: string; mode: string; niche: string; keywords: string[]; markets: string[] }
  | { type: "turn.finished"; runId: string; status: "SUCCEEDED" | "FAILED"; answer: string; proposals: DecisionProposal[]; error: string | null };

export interface JarvisTurnResult {
  runId: string;
  status: "SUCCEEDED" | "FAILED";
  answer: string;
  error: string | null;
  proposals: DecisionProposal[];
  delegated: DelegatedReport[];
  briefs: ProductBrief[];
  launched: JarvisToolEnv["launched"];
  memoriesUsed: MemoryHit[];
  toolCalls: Array<{ id: string; name: string; input: unknown; output?: unknown; error?: string }>;
  usage: { inputTokens: number; outputTokens: number };
  turns: number;
}

/**
 * JarvisCore — the CEO's orchestrator. One conversation turn = one JARVIS AgentRun:
 * the model (or the SANDBOX planner) reads memory and data through tools, delegates to the
 * department agents in parallel (child runs), may propose a decision, and streams its answer.
 * Every step is persisted; the CEO's decision itself never happens here.
 */
export class JarvisCore {
  private readonly policy: JarvisPolicy;
  private readonly agentPolicy: AgentPolicy;
  private readonly gatekeeper: GatekeeperPolicy;

  constructor(private readonly deps: JarvisDeps) {
    this.policy = deps.policy ?? JARVIS_POLICY;
    this.agentPolicy = deps.agentPolicy ?? AGENT_POLICY;
    this.gatekeeper = deps.gatekeeper ?? DEFAULT_POLICY;
  }

  get policyVersion(): string {
    return `${this.policy.version}+${this.agentPolicy.version}+${this.gatekeeper.version}`;
  }

  toolSpecs(): ToolSpec[] {
    return Object.values(JARVIS_TOOLS).map((t) => ({ name: t.name, description: t.description, input_schema: toInputSchema(t.input) }));
  }

  /** Streamed turn: iterate the events; the last one is `turn.finished`. */
  chat(input: JarvisTurnInput): AsyncIterable<JarvisEvent> {
    const ch = new EventChannel<JarvisEvent>();
    this.execute(input, (e) => ch.push(e)).then(() => ch.close(), (err) => ch.fail(err));
    return ch;
  }

  /** Non-streamed turn (scripts, tests). */
  ask(input: JarvisTurnInput, onEvent?: (e: JarvisEvent) => void): Promise<JarvisTurnResult> {
    return this.execute(input, onEvent ?? (() => {}));
  }

  private async execute(input: JarvisTurnInput, emit: (e: JarvisEvent) => void): Promise<JarvisTurnResult> {
    const { llm, store, clock, data, memory } = this.deps;
    const asOf = clock();
    const routing = routeMessage(input.message, this.policy);
    const focus = await this.resolveFocus(input.focusEvaluationId ?? null);
    const history = (input.history ?? []).slice(-2 * this.policy.llm.historyTurns);
    const runId = await store.createRun({
      agent: "JARVIS", parentRunId: null, conversationId: input.conversationId, task: input.message,
      input: { message: input.message, conversationId: input.conversationId, focus, routing, historyTurns: history.length },
      mode: llm.mode, model: llm.model, policyVersion: this.policyVersion,
      projectId: null, productId: focus?.productId ?? null, evaluationId: focus?.evaluationId ?? null, startedAt: asOf,
    });
    emit({ type: "turn.started", runId, conversationId: input.conversationId, mode: llm.mode, model: llm.model, focus, routing });

    const env: JarvisToolEnv = {
      data, memory, asOf, runId, policy: this.policy, gatekeeper: this.gatekeeper, focus,
      proposals: [], delegated: [], memoriesUsed: [], briefs: [], launched: [], missions: this.deps.missions ?? null,
      delegate: (tasks) => this.delegate(tasks, runId, asOf, emit),
    };
    const tools = this.toolSpecs();
    const userTurn = renderUserTurn(input.message, focus, asOf);
    const messages: MessageParam[] = [...toHistory(history), { role: "user", content: userTurn }];
    await store.addMessage(runId, { role: "user", content: userTurn, createdAt: clock() });

    const toolCalls: JarvisTurnResult["toolCalls"] = [];
    const usage = { inputTokens: 0, outputTokens: 0 };
    let turns = 0;

    const finish = async (status: "SUCCEEDED" | "FAILED", answer: string, error: string | null): Promise<JarvisTurnResult> => {
      const output = {
        answer, proposals: env.proposals, routing,
        delegated: env.delegated.map((d) => ({ agent: d.agent, runId: d.runId, status: d.status, recommendation: d.recommendation, evaluationId: d.evaluationId })),
        memoriesUsed: env.memoriesUsed.map((m) => ({ id: m.id, kind: m.kind, score: m.score })),
        briefs: env.briefs,
        missions: env.launched,
      };
      await store.finishRun(runId, { status, output, ...(error ? { error } : {}), tokensIn: usage.inputTokens, tokensOut: usage.outputTokens, finishedAt: clock() });
      if (status === "SUCCEEDED" && env.delegated.length) await this.rememberOutcome(runId, env, focus, asOf);
      emit({ type: "turn.finished", runId, status, answer, proposals: env.proposals, error });
      return { runId, status, answer, error, proposals: env.proposals, delegated: env.delegated, briefs: env.briefs, launched: env.launched, memoriesUsed: env.memoriesUsed, toolCalls, usage, turns };
    };

    try {
      while (turns < this.policy.llm.maxTurns) {
        turns++;
        const res = await llm.respond({
          system: JARVIS_SYSTEM_PROMPT, tools, messages, maxTokens: this.policy.llm.maxTokens, effort: this.policy.llm.effort,
          situation: { message: input.message, focus, routing, gatekeeperVersion: this.gatekeeper.version },
        }, (delta) => emit({ type: "text", delta }));
        usage.inputTokens += res.usage.inputTokens;
        usage.outputTokens += res.usage.outputTokens;
        messages.push({ role: "assistant", content: res.content });
        await store.addMessage(runId, { role: "assistant", content: { model: res.model, stopReason: res.stopReason, blocks: res.content }, createdAt: clock() });

        if (res.stopReason === "refusal") {
          return await finish("FAILED", "", `El modelo declinó la petición (${res.stopDetails?.category ?? "sin categoría"}): ${res.stopDetails?.explanation ?? ""}`.trim());
        }
        if (res.stopReason === "max_tokens") return await finish("FAILED", "", "Respuesta truncada por max_tokens.");

        const uses = res.content.filter((b): b is Extract<typeof b, { type: "tool_use" }> => b.type === "tool_use");
        if (uses.length === 0) {
          const answer = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("").trim();
          return await finish(answer ? "SUCCEEDED" : "FAILED", answer, answer ? null : "Jarvis terminó sin respuesta.");
        }

        const results: Array<{ type: "tool_result"; tool_use_id: string; content: string; is_error?: true }> = [];
        for (const use of uses) {
          emit({ type: "tool.started", toolUseId: use.id, name: use.name, input: use.input });
          const briefsBefore = env.briefs.length;
          const launchedBefore = env.launched.length;
          const outcome = await runJarvisTool(use.name, use.input, env);
          toolCalls.push({ id: use.id, name: use.name, input: use.input, ...outcome });
          emit({ type: "tool.finished", toolUseId: use.id, name: use.name, ok: outcome.error === undefined, preview: preview(use.name, outcome) });
          for (const brief of env.briefs.slice(briefsBefore)) emit({ type: "manager.brief", brief });
          for (const m of env.launched.slice(launchedBefore)) emit({ type: "mission.launched", ...m });
          if (use.name === "propose_decision" && outcome.error === undefined) {
            const p = env.proposals.find((x) => x.evaluationId === (use.input as { evaluationId?: string }).evaluationId);
            if (p) emit({ type: "proposal", proposal: p });
          }
          await store.addMessage(runId, {
            role: "tool", toolName: use.name, createdAt: clock(),
            content: { toolUseId: use.id, input: use.input, ...(outcome.error !== undefined ? { error: outcome.error } : { output: outcome.output }) },
          });
          results.push(outcome.error !== undefined
            ? { type: "tool_result", tool_use_id: use.id, content: outcome.error, is_error: true }
            : { type: "tool_result", tool_use_id: use.id, content: JSON.stringify(outcome.output) });
        }
        messages.push({ role: "user", content: results });
      }
      return await finish("FAILED", "", `Sin respuesta tras ${this.policy.llm.maxTurns} turnos.`);
    } catch (e) {
      return await finish("FAILED", "", `Error del proveedor LLM: ${(e as Error).message}`);
    }
  }

  private async resolveFocus(evaluationId: string | null): Promise<Focus | null> {
    if (!evaluationId) return null;
    const e = await this.deps.data.evaluation(evaluationId);
    return e ? { evaluationId, productId: e.productId, name: e.name } : null;
  }

  /** Department agents in parallel, each a child run of the Jarvis run; progress is streamed. */
  private async delegate(tasks: DelegateTask[], parentRunId: string, asOf: Date, emit: (e: JarvisEvent) => void): Promise<DelegatedReport[]> {
    if (this.deps.agentDispatch) return this.deps.agentDispatch.dispatch(tasks, parentRunId, emit);
    const runtime = new AgentRuntime({
      llm: this.deps.agentLlm, store: this.deps.store, clock: this.deps.clock, policy: this.agentPolicy, gatekeeper: this.gatekeeper,
      onEvent: (e) => {
        if (e.type === "run.started") emit({ type: "agent.started", runId: e.runId, parentRunId: e.parentRunId, agent: e.agent, objective: e.objective });
        else if (e.type === "tool.finished") emit({ type: "agent.tool", runId: e.runId, agent: e.agent, name: e.name, ok: e.ok });
        else emit({ type: "agent.finished", runId: e.runId, agent: e.agent, status: e.status, recommendation: e.recommendation, summary: e.summary, error: e.error });
      },
    });
    const contexts = new Map<string, Awaited<ReturnType<JarvisData["agentContext"]>>>();
    for (const id of new Set(tasks.map((t) => t.evaluationId))) contexts.set(id, await this.deps.data.agentContext(id, asOf));
    return Promise.all(tasks.map(async (t): Promise<DelegatedReport> => {
      const context = contexts.get(t.evaluationId);
      if (!context) {
        return { agent: t.agent, runId: "", evaluationId: t.evaluationId, status: "FAILED", recommendation: null, confidence: null, summary: null, report: null, error: `Evaluación ${t.evaluationId} no encontrada.`, consultations: [] };
      }
      const r = await runtime.run({ agent: t.agent, objective: t.objective, context }, { runId: parentRunId, depth: 0 });
      return {
        agent: t.agent, runId: r.runId, evaluationId: t.evaluationId, status: r.status,
        recommendation: r.report?.recommendation ?? null, confidence: r.report?.confidence ?? null, summary: r.report?.summary ?? null,
        report: r.report, error: r.error,
        consultations: r.children.map((c) => ({ agent: c.agent, runId: c.runId, recommendation: c.report?.recommendation ?? null })),
      };
    }));
  }

  /** Conclusions of analysis turns become CONVERSATION memories (recallable later). */
  private async rememberOutcome(runId: string, env: JarvisToolEnv, focus: Focus | null, asOf: Date): Promise<void> {
    const byEval = new Map<string, DelegatedReport[]>();
    for (const d of env.delegated) byEval.set(d.evaluationId, [...(byEval.get(d.evaluationId) ?? []), d]);
    for (const [evaluationId, reports] of byEval) {
      const e = await this.deps.data.evaluation(evaluationId);
      if (!e) continue;
      const proposal = env.proposals.find((p) => p.evaluationId === evaluationId);
      const briefs = env.briefs.filter((b) => b.evaluationId === evaluationId);
      const recs = reports.map((r) => `${AGENT_NAME[r.agent]}: ${r.status === "SUCCEEDED" ? REC_LABEL[r.recommendation ?? "INFO"] : "sin informe"}`).join("; ");
      const content = `${isoDate(asOf)} · Análisis de ${e.name} (Gatekeeper ${e.result.totalScore}/100, ${e.result.verdict}). ${recs}.${briefs.map((b) => ` ${b.managerKey === "HEAD_GROWTH" ? "Head of Growth" : "Head of Supply"}: ${b.headline}.`).join("")}${proposal ? ` Propuesta de Jarvis: ${DECISION_LABEL[proposal.type]} — ${proposal.rationale}` : ""}`;
      await this.deps.memory.remember({
        kind: "CONVERSATION", content, productId: e.productId, sourceKey: `jarvis-run:${runId}:${evaluationId}`,
        metadata: { runId, evaluationId, focus: focus?.evaluationId ?? null }, createdAt: asOf,
      });
    }
  }
}

function renderUserTurn(message: string, focus: Focus | null, asOf: Date): string {
  return [
    message,
    "",
    "---",
    `Fecha: ${isoDate(asOf)}.`,
    focus ? `Producto en foco: ${focus.name} (evaluationId ${focus.evaluationId}, productId ${focus.productId}).` : "Producto en foco: ninguno.",
  ].join("\n");
}

function toHistory(h: NonNullable<JarvisTurnInput["history"]>): MessageParam[] {
  const out: MessageParam[] = [];
  for (const m of h) {
    if (!m.text.trim()) continue;
    const last = out[out.length - 1];
    if (last && last.role === m.role) { last.content = `${last.content as string}\n\n${m.text}`; continue; }
    if (out.length === 0 && m.role === "assistant") continue; // must start with the user
    out.push({ role: m.role, content: m.text });
  }
  if (out.length && out[out.length - 1]!.role === "user") out.pop(); // the new user turn follows
  return out;
}

function preview(name: string, o: { output?: unknown; error?: string }): string {
  if (o.error !== undefined) return o.error.slice(0, 200);
  const v = o.output as Record<string, unknown>;
  switch (name) {
    case "search_memory": return `${(v.hits as unknown[]).length} recuerdo(s)`;
    case "find_products": return `${(v.matches as unknown[]).length} coincidencia(s)`;
    case "get_evaluation": { const s = v.summary as { totalScore: number; verdict: string }; return `${v.name as string}: ${s.totalScore}/100 ${s.verdict}`; }
    case "delegate": return (v.reports as Array<{ agent: DepartmentAgent; recommendation: string | null; status: string }>).map((r) => `${AGENT_NAME[r.agent]} ${r.status === "SUCCEEDED" ? REC_LABEL[r.recommendation ?? "INFO"] : "falló"}`).join(" · ");
    case "propose_decision": return `Propuesta: ${DECISION_LABEL[v.type as keyof typeof DECISION_LABEL]}`;
    case "daily_briefing": return v.headline as string;
    case "pipeline_overview": return `${v.total as number} producto(s)`;
    case "remember": return `Guardado (${v.kind as string})`;
    case "launch_mission": return `Misión ${(v.missionId as string).slice(-6)} · ${(v.keywords as string[]).join(", ")} · ${(v.markets as string[]).join("/")}`;
    case "swarm_status": return `${(v.missions as unknown[]).length} misión(es)`;
    default: return "ok";
  }
}
