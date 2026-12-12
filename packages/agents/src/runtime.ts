import { canonicalJson, DEFAULT_POLICY, type GatekeeperPolicy } from "@evolvix/gatekeeper";
import { z } from "zod";
import { AGENT_DEFINITIONS, type AgentDefinition } from "./agents/definitions.js";
import type { AgentContext } from "./context.js";
import type { LlmProvider, MessageParam, ToolSpec } from "./llm/provider.js";
import { AGENT_POLICY, type AgentPolicy } from "./policy.js";
import { agentReportSchema, consultSchema, toInputSchema, type AgentReport, type AgentTask, type DepartmentAgent } from "./protocol.js";
import type { RunStore } from "./store.js";
import { TOOLS, ToolError, type ToolEnv } from "./tools/index.js";

export const SUBMIT_REPORT = "submit_report";
export const CONSULT_AGENT = "consult_agent";

export interface RuntimeDeps {
  llm: LlmProvider;
  store: RunStore;
  /** Injected clock for run timestamps (the core never reads the system clock). */
  clock: () => Date;
  policy?: AgentPolicy;
  gatekeeper?: GatekeeperPolicy;
  /** Live progress observer (Command Center streaming). Must not throw. */
  onEvent?: (event: RuntimeEvent) => void;
}

/** Progress events emitted while agents work (consultations included). */
export type RuntimeEvent =
  | { type: "run.started"; runId: string; parentRunId: string | null; agent: DepartmentAgent; objective: string }
  | { type: "tool.finished"; runId: string; agent: DepartmentAgent; toolUseId: string; name: string; ok: boolean; error?: string }
  | {
      type: "run.finished"; runId: string; agent: DepartmentAgent; status: "SUCCEEDED" | "FAILED";
      recommendation: AgentReport["recommendation"] | null; summary: string | null; error: string | null;
    };

export interface ToolCallRecord {
  id: string;
  name: string;
  input: unknown;
  output?: unknown;
  error?: string;
}

export interface AgentRunResult {
  runId: string;
  agent: DepartmentAgent;
  status: "SUCCEEDED" | "FAILED";
  report: AgentReport | null;
  error: string | null;
  toolCalls: ToolCallRecord[];
  children: AgentRunResult[];
  usage: { inputTokens: number; outputTokens: number };
  turns: number;
}

const NUDGE = "No has llamado a submit_report. Termina ahora llamando a submit_report con tu informe estructurado.";

/**
 * Agent loop on the Messages API (manual loop: every step is validated and persisted).
 * - Tool inputs are validated with zod; invalid input or expected failures go back as is_error results.
 * - consult_agent runs another agent as a child run (parentRunId) up to `maxConsultDepth`.
 * - submit_report is validated against the report schema, and its evidence must cite tool calls of this run.
 */
export class AgentRuntime {
  private readonly policy: AgentPolicy;
  private readonly gatekeeper: GatekeeperPolicy;

  constructor(private readonly deps: RuntimeDeps) {
    this.policy = deps.policy ?? AGENT_POLICY;
    this.gatekeeper = deps.gatekeeper ?? DEFAULT_POLICY;
  }

  toolSpecs(agent: AgentDefinition, depth: number): ToolSpec[] {
    const specs: ToolSpec[] = agent.tools.map((name) => {
      const t = TOOLS[name];
      if (!t) throw new Error(`agent ${agent.kind}: unknown tool ${name}`);
      return { name: t.name, description: t.description, input_schema: toInputSchema(t.input) };
    });
    if (agent.consults.length > 0 && depth < this.policy.llm.maxConsultDepth) {
      specs.push({
        name: CONSULT_AGENT,
        description: `Consulta a otro agente de Evolvix (${agent.consults.join(", ")}) y recibe su informe estructurado. Úsalo cuando la decisión dependa de su especialidad.`,
        input_schema: toInputSchema(consultSchema.extend({ agent: z.enum(agent.consults as [DepartmentAgent, ...DepartmentAgent[]]) })),
      });
    }
    specs.push({
      name: SUBMIT_REPORT,
      description: "Entrega el informe final estructurado. Llámala una sola vez, al final. Cada hallazgo cita en evidence los tool_use id que lo sustentan.",
      input_schema: toInputSchema(agentReportSchema),
    });
    return specs;
  }

  /**
   * Run an agent. With `opts.runId` the run was queued beforehand (QUEUED row): the runtime claims it
   * instead of creating a new one, so the id the CEO was redirected to is the one that gets the trace.
   */
  async run(task: AgentTask, parent?: { runId: string; depth: number }, opts: { runId?: string } = {}): Promise<AgentRunResult> {
    const { llm, store, clock } = this.deps;
    const agent = AGENT_DEFINITIONS[task.agent];
    const depth = parent?.depth ?? 0;
    const ctx = task.context;
    const newRun = {
      agent: agent.kind, parentRunId: parent?.runId ?? null, task: task.objective,
      input: { objective: task.objective, brief: renderBrief(task), context: summarizeContext(ctx) },
      mode: llm.mode, model: llm.model, policyVersion: `${this.policy.version}+${this.gatekeeper.version}`,
      projectId: ctx.projectId ?? null, productId: ctx.productId ?? null, evaluationId: ctx.evaluationId ?? null,
      startedAt: clock(),
    };
    let runId: string;
    if (opts.runId) {
      if (!store.claimRun) throw new Error("this run store cannot claim queued runs");
      await store.claimRun(opts.runId, newRun);
      runId = opts.runId;
    } else {
      runId = await store.createRun(newRun);
    }
    const emit = (e: RuntimeEvent) => { try { this.deps.onEvent?.(e); } catch { /* observers never break a run */ } };
    emit({ type: "run.started", runId, parentRunId: parent?.runId ?? null, agent: agent.kind, objective: task.objective });

    const env: ToolEnv = { ctx, policy: this.policy, gatekeeper: this.gatekeeper };
    const tools = this.toolSpecs(agent, depth);
    const allowed = new Set(tools.map((t) => t.name));
    const messages: MessageParam[] = [{ role: "user", content: renderBrief(task) }];
    await store.addMessage(runId, { role: "user", content: messages[0]!.content, createdAt: clock() });

    const calls: ToolCallRecord[] = [];
    const children: AgentRunResult[] = [];
    const usage = { inputTokens: 0, outputTokens: 0 };
    let nudged = false;
    let turns = 0;

    const finish = async (status: "SUCCEEDED" | "FAILED", report: AgentReport | null, error: string | null): Promise<AgentRunResult> => {
      await store.finishRun(runId, {
        status, ...(report ? { output: report } : {}), ...(error ? { error } : {}),
        tokensIn: usage.inputTokens, tokensOut: usage.outputTokens, finishedAt: clock(),
      });
      emit({ type: "run.finished", runId, agent: agent.kind, status, recommendation: report?.recommendation ?? null, summary: report?.summary ?? null, error });
      return { runId, agent: agent.kind, status, report, error, toolCalls: calls, children, usage, turns };
    };

    try {
      while (turns < this.policy.llm.maxTurns) {
        turns++;
        const res = await llm.createMessage({
          agent, context: ctx, system: agent.systemPrompt, tools, messages,
          maxTokens: this.policy.llm.maxTokens, effort: this.policy.llm.effort,
        });
        usage.inputTokens += res.usage.inputTokens;
        usage.outputTokens += res.usage.outputTokens;
        messages.push({ role: "assistant", content: res.content });
        await store.addMessage(runId, { role: "assistant", content: { model: res.model, stopReason: res.stopReason, blocks: res.content }, createdAt: clock() });

        if (res.stopReason === "refusal") {
          return await finish("FAILED", null, `El modelo declinó la tarea (${res.stopDetails?.category ?? "sin categoría"}): ${res.stopDetails?.explanation ?? ""}`.trim());
        }
        if (res.stopReason === "max_tokens") return await finish("FAILED", null, "Respuesta truncada por max_tokens.");

        const uses = res.content.filter((b): b is Extract<typeof b, { type: "tool_use" }> => b.type === "tool_use");
        if (uses.length === 0) {
          if (nudged) {
            const said = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join(" ").trim();
            return await finish("FAILED", null, `El agente terminó sin entregar submit_report.${said ? ` Último mensaje: ${said}` : ""}`);
          }
          nudged = true;
          messages.push({ role: "user", content: NUDGE });
          await store.addMessage(runId, { role: "user", content: NUDGE, createdAt: clock() });
          continue;
        }

        // Execute in order, submit_report last so it can cite calls from the same turn.
        const ordered = [...uses.filter((u) => u.name !== SUBMIT_REPORT), ...uses.filter((u) => u.name === SUBMIT_REPORT)];
        const results = new Map<string, { content: string; isError: boolean }>();
        let report: AgentReport | null = null;
        for (const use of ordered) {
          let outcome: { output?: unknown; error?: string };
          if (!allowed.has(use.name)) {
            outcome = { error: `Herramienta no disponible para ${agent.name}: ${use.name}.` };
          } else if (use.name === SUBMIT_REPORT) {
            const v = this.validateReport(use.input, calls);
            if (v.ok) { report = v.report; outcome = { output: "Informe recibido." }; } else outcome = { error: v.error };
          } else if (use.name === CONSULT_AGENT) {
            outcome = await this.consult(use.input, task, runId, depth, agent, children);
          } else {
            outcome = runTool(use.name, use.input, env);
          }
          const record: ToolCallRecord = { id: use.id, name: use.name, input: use.input, ...outcome };
          if (use.name !== SUBMIT_REPORT) {
            calls.push(record);
            emit({ type: "tool.finished", runId, agent: agent.kind, toolUseId: use.id, name: use.name, ok: outcome.error === undefined, ...(outcome.error !== undefined ? { error: outcome.error } : {}) });
          }
          results.set(use.id, outcome.error !== undefined
            ? { content: outcome.error, isError: true }
            : { content: typeof outcome.output === "string" ? outcome.output : JSON.stringify(outcome.output), isError: false });
          await store.addMessage(runId, {
            role: "tool", toolName: use.name, createdAt: clock(),
            content: { toolUseId: use.id, input: use.input, ...(outcome.error !== undefined ? { error: outcome.error } : { output: outcome.output }) },
          });
        }
        if (report) return await finish("SUCCEEDED", report, null);
        messages.push({
          role: "user",
          content: uses.map((u) => {
            const r = results.get(u.id)!;
            return { type: "tool_result" as const, tool_use_id: u.id, content: r.content, ...(r.isError ? { is_error: true } : {}) };
          }),
        });
      }
      return await finish("FAILED", null, `Sin informe tras ${this.policy.llm.maxTurns} turnos.`);
    } catch (e) {
      return await finish("FAILED", null, `Error del proveedor LLM: ${(e as Error).message}`);
    }
  }

  private validateReport(input: unknown, calls: ToolCallRecord[]): { ok: true; report: AgentReport } | { ok: false; error: string } {
    const parsed = agentReportSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: `Informe inválido: ${parsed.error.issues.map((i) => `${i.path.join(".") || "(raíz)"}: ${i.message}`).join("; ")}` };
    }
    const valid = new Set(calls.filter((c) => c.error === undefined).map((c) => c.id));
    const bad = parsed.data.findings.flatMap((f) => f.evidence).filter((id) => !valid.has(id));
    if (bad.length > 0) {
      return { ok: false, error: `Evidencia inexistente o fallida: ${[...new Set(bad)].join(", ")}. Cita solo tool_use id de llamadas correctas de esta ejecución.` };
    }
    return { ok: true, report: parsed.data };
  }

  private async consult(
    input: unknown, task: AgentTask, runId: string, depth: number, agent: AgentDefinition, children: AgentRunResult[],
  ): Promise<{ output?: unknown; error?: string }> {
    const parsed = consultSchema.safeParse(input);
    if (!parsed.success || !agent.consults.includes(parsed.data.agent)) {
      return { error: `Consulta inválida: agentes permitidos ${agent.consults.join(", ")}, pregunta de 10–1000 caracteres.` };
    }
    const child = await this.run(
      { agent: parsed.data.agent, objective: `${parsed.data.question}\n\n(Consulta de ${agent.name}. Objetivo original: ${task.objective})`, context: task.context },
      { runId, depth: depth + 1 },
    );
    children.push(child);
    if (child.status !== "SUCCEEDED" || !child.report) return { error: `${AGENT_DEFINITIONS[parsed.data.agent].name} no pudo responder: ${child.error}` };
    const { summary, recommendation, confidence, findings, metrics, actions } = child.report;
    return { output: { agent: parsed.data.agent, runId: child.runId, summary, recommendation, confidence, findings: findings.map(({ evidence: _e, ...f }) => f), metrics, actions } };
  }
}

/** Validate input with the tool's zod schema and run it; failures become is_error results. */
export function runTool(name: string, input: unknown, env: ToolEnv): { output?: unknown; error?: string } {
  const tool = TOOLS[name];
  if (!tool) return { error: `Herramienta desconocida: ${name}` };
  const parsed = tool.input.safeParse(input ?? {});
  if (!parsed.success) {
    return { error: `Entrada inválida para ${name}: ${parsed.error.issues.map((i) => `${i.path.join(".") || "(raíz)"}: ${i.message}`).join("; ")}` };
  }
  try {
    return { output: tool.run(parsed.data, env) };
  } catch (e) {
    if (e instanceof ToolError) return { error: e.message };
    return { error: `Error interno en ${name}: ${(e as Error).message}` };
  }
}

/** Compact, deterministic description of the context (what the model sees first; tools hold the data). */
export function summarizeContext(ctx: AgentContext) {
  const c = ctx.candidate;
  return {
    asOf: ctx.asOf,
    candidate: c && {
      id: c.id, name: c.product.name, category: c.product.category, dimensions: c.product.dimensions,
      attributes: Object.entries(c.product.attributes).filter(([, v]) => v).map(([k]) => k),
      sourcing: {
        unitCostUsd: c.sourcing.unitCost, incoterm: c.sourcing.incoterm, origin: c.sourcing.originCountry, moq: c.sourcing.moq,
        unitsPerShipment: c.sourcing.unitsPerShipment, manufacturingDays: c.sourcing.manufacturingDays,
        freight: c.sourcing.freight ? { mode: c.sourcing.freight.mode, transitDays: c.sourcing.freight.transitDays } : null,
      },
      primaryMarketplace: c.primaryMarketplace,
      markets: c.markets.map((m) => ({ marketplace: m.marketplace, sellingPrice: m.sellingPrice })),
      signals: {
        monthlyUnitsTopSeller: c.signals.monthlyUnits, bsr90dAvg: c.signals.bsr90dAvg, bsr365dAvg: c.signals.bsr365dAvg,
        competitors: c.signals.competitors.length, ppcConversionRate: c.signals.ppcConversionRate,
      },
      legal: c.legal,
    },
    data: {
      keywords: ctx.keywords?.length ?? 0,
      reviews: ctx.reviews?.length ?? 0,
      supplierQuotes: ctx.quotes?.map((q) => q.supplier) ?? [],
    },
  };
}

export function renderBrief(task: AgentTask): string {
  return [
    `# Tarea para ${AGENT_DEFINITIONS[task.agent].name}`,
    task.objective,
    "## Contexto disponible (resumen; los datos completos los leen tus herramientas)",
    "```json",
    canonicalJson(summarizeContext(task.context)),
    "```",
  ].join("\n\n");
}
