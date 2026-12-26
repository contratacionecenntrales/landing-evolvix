import type Anthropic from "@anthropic-ai/sdk";
import { SILICONE_CONTAINERS } from "@evolvix/gatekeeper";
import { describe, expect, it } from "vitest";
import {
  AGENT_DEFINITIONS, AgentRuntime, DEPARTMENT_AGENTS, MemoryRunStore, renderBrief, SandboxProvider, sandboxContext,
  type LlmProvider, type LlmRequest, type LlmResponse,
} from "../src/index.js";
import { AS_OF, stepClock } from "./helpers.js";

const objective = "Evalúa el candidato para su lanzamiento en Amazon US.";

async function sandboxRun(agent: (typeof DEPARTMENT_AGENTS)[number]) {
  const store = new MemoryRunStore();
  const rt = new AgentRuntime({ llm: new SandboxProvider(), store, clock: stepClock() });
  const result = await rt.run({ agent, objective, context: await sandboxContext(AS_OF) });
  return { result, store };
}

describe("SANDBOX: the six departmental agents", () => {
  for (const agent of DEPARTMENT_AGENTS) {
    it(`${agent} completes with an evidence-backed report`, async () => {
      const { result, store } = await sandboxRun(agent);
      expect(result.error).toBeNull();
      expect(result.status).toBe("SUCCEEDED");
      const ids = new Set(result.toolCalls.map((c) => c.id));
      for (const f of result.report!.findings) for (const e of f.evidence) expect(ids.has(e)).toBe(true);
      expect(result.toolCalls.every((c) => c.error === undefined)).toBe(true);
      const run = store.get(result.runId);
      expect(run.status).toBe("SUCCEEDED");
      expect(run.mode).toBe("SANDBOX");
      expect(run.policyVersion).toBe("evolvix-agents-2026.12+evolvix-2026.12");
      // brief + (assistant + tool) per call + final assistant + submit_report tool record
      expect(run.messages[0]!.role).toBe("user");
      expect(run.messages.filter((m) => m.role === "tool").length).toBe(result.toolCalls.length + 1);
    });
  }

  it("is deterministic: same context → identical reports and traces", async () => {
    const a = await sandboxRun("CFO");
    const b = await sandboxRun("CFO");
    expect(b.result.report).toEqual(a.result.report);
    expect(b.store.get(b.result.runId).messages).toEqual(a.store.get(a.result.runId).messages);
  });

  it("only calls tools the agent owns", async () => {
    for (const agent of DEPARTMENT_AGENTS) {
      const { result } = await sandboxRun(agent);
      const allowed = new Set([...AGENT_DEFINITIONS[agent].tools, "consult_agent"]);
      for (const c of result.toolCalls) expect(allowed.has(c.name)).toBe(true);
    }
  });

  it("Hunter consults Compliance as a child run (one level, no further consults)", async () => {
    const { result, store } = await sandboxRun("HUNTER");
    expect(result.children).toHaveLength(1);
    const child = result.children[0]!;
    expect(child.agent).toBe("COMPLIANCE");
    expect(store.get(child.runId).parentRunId).toBe(result.runId);
    const consult = result.toolCalls.find((c) => c.name === "consult_agent")!;
    expect(consult.output).toMatchObject({ agent: "COMPLIANCE", runId: child.runId, recommendation: child.report!.recommendation });
    // PASS on the Gatekeeper but certifications pending → Hunter recommends REVIEW, not GO.
    expect(result.report!.recommendation).toBe("REVIEW");
    expect(result.report!.metrics.gatekeeperScore).toBeGreaterThan(70);
  });

  it("CFO numbers come straight from the tools", async () => {
    const { result } = await sandboxRun("CFO");
    const ue = result.toolCalls.find((c) => c.name === "calculate_unit_economics")!.output as { netMargin: number };
    const cf = result.toolCalls.find((c) => c.name === "batch_cash_flow")!.output as { peakCashNeed: number };
    expect(result.report!.metrics.netMargin).toBe(ue.netMargin);
    expect(result.report!.metrics.peakCashNeed).toBe(cf.peakCashNeed);
    expect(result.report!.metrics.peakCashNeed).toBe(10904.36);
  });

  it("CFO never asks the CEO to fund a batch it advises against", async () => {
    const rt = new AgentRuntime({ llm: new SandboxProvider(), store: new MemoryRunStore(), clock: stepClock() });
    const ctx = await sandboxContext(AS_OF);
    const r = await rt.run({ agent: "CFO", objective, context: { ...ctx, candidate: { ...ctx.candidate!, markets: ctx.candidate!.markets.map((m) => ({ ...m, sellingPrice: m.sellingPrice * 0.6 })) } } });
    expect(r.report!.recommendation).toBe("NO_GO");
    expect(r.report!.actions.some((a) => /caja para el primer lote/.test(a.action))).toBe(false);
  });

  it("Listing fails explicitly without Cerebro/Magnet data instead of inventing keywords", async () => {
    const rt = new AgentRuntime({ llm: new SandboxProvider(), store: new MemoryRunStore(), clock: stepClock() });
    const ctx = { ...(await sandboxContext(AS_OF)), keywords: [] };
    const r = await rt.run({ agent: "LISTING", objective, context: ctx });
    expect(r.status).toBe("FAILED");
    expect(r.error).toMatch(/Sin keywords de Cerebro\/Magnet/);
  });
});

// ─── Scripted provider: exercises the runtime's validation paths ──────────────
type Script = (req: LlmRequest, turn: number) => Omit<LlmResponse, "id" | "model" | "usage" | "stopDetails"> & { stopDetails?: LlmResponse["stopDetails"] };

class ScriptedProvider implements LlmProvider {
  readonly mode = "LIVE" as const;
  readonly model = "scripted";
  readonly requests: LlmRequest[] = [];
  constructor(private readonly script: Script) {}
  async createMessage(req: LlmRequest): Promise<LlmResponse> {
    this.requests.push(structuredClone(req));
    const r = this.script(req, this.requests.length);
    return { id: `m${this.requests.length}`, model: "scripted", usage: { inputTokens: 100, outputTokens: 10, cacheReadTokens: 0 }, stopDetails: null, ...r };
  }
}
const use = (id: string, name: string, input: unknown) => ({ type: "tool_use" as const, id, name, input });
const text = (t: string) => ({ type: "text" as const, text: t, citations: null });
const report = (evidence: string[]) => ({
  summary: "Informe de prueba suficientemente largo.", recommendation: "INFO", confidence: 0.5,
  findings: [{ title: "Hallazgo", detail: "Detalle del hallazgo.", severity: "INFO", evidence }],
  actions: [], metrics: { x: 1 }, artifacts: [],
});
const ctx = { asOf: AS_OF, candidate: SILICONE_CONTAINERS };

function lastToolResults(req: LlmRequest) {
  const m = req.messages[req.messages.length - 1]!;
  return (Array.isArray(m.content) ? m.content : []).filter((b) => b.type === "tool_result") as Anthropic.Beta.BetaToolResultBlockParam[];
}

describe("runtime validation", () => {
  it("returns invalid tool input and bad evidence as is_error, then accepts the corrected report", async () => {
    const llm = new ScriptedProvider((_req, turn) => {
      if (turn === 1) return { content: [text("Calculo."), use("t1", "calculate_unit_economics", { sellingPrice: -5 })], stopReason: "tool_use" };
      if (turn === 2) return { content: [use("t2", "calculate_unit_economics", {})], stopReason: "tool_use" };
      if (turn === 3) return { content: [use("t3", "submit_report", report(["t1"]))], stopReason: "tool_use" };
      return { content: [use("t4", "submit_report", report(["t2"]))], stopReason: "tool_use" };
    });
    const store = new MemoryRunStore();
    const r = await new AgentRuntime({ llm, store, clock: stepClock() }).run({ agent: "CFO", objective, context: ctx });
    expect(r.status).toBe("SUCCEEDED");
    expect(r.turns).toBe(4);
    const [after1, , after3] = [llm.requests[1]!, llm.requests[2]!, llm.requests[3]!].map(lastToolResults);
    expect(after1![0]).toMatchObject({ tool_use_id: "t1", is_error: true });
    expect(String(after1![0]!.content)).toMatch(/Entrada inválida.*sellingPrice/);
    expect(after3![0]).toMatchObject({ tool_use_id: "t3", is_error: true });
    expect(String(after3![0]!.content)).toMatch(/Evidencia inexistente o fallida: t1/);
    expect(r.usage).toEqual({ inputTokens: 400, outputTokens: 40 });
    expect(store.get(r.runId).finish).toMatchObject({ tokensIn: 400, tokensOut: 40, status: "SUCCEEDED" });
  });

  it("assistant content (incl. thinking blocks) is replayed unchanged", async () => {
    const thinking = { type: "thinking" as const, thinking: "", signature: "sig-abc" };
    const llm = new ScriptedProvider((_req, turn) => turn === 1
      ? { content: [thinking, use("t1", "calculate_unit_economics", {})], stopReason: "tool_use" }
      : { content: [use("t2", "submit_report", report(["t1"]))], stopReason: "tool_use" });
    await new AgentRuntime({ llm, store: new MemoryRunStore(), clock: stepClock() }).run({ agent: "CFO", objective, context: ctx });
    expect(llm.requests[1]!.messages[1]).toEqual({ role: "assistant", content: [thinking, use("t1", "calculate_unit_economics", {})] });
  });

  it("rejects tools the agent does not own", async () => {
    const llm = new ScriptedProvider((_req, turn) => turn === 1
      ? { content: [use("t1", "plan_ppc_launch", {}), use("t2", "calculate_unit_economics", {})], stopReason: "tool_use" }
      : { content: [use("t3", "submit_report", report(["t2"]))], stopReason: "tool_use" });
    const r = await new AgentRuntime({ llm, store: new MemoryRunStore(), clock: stepClock() }).run({ agent: "CFO", objective, context: ctx });
    expect(r.status).toBe("SUCCEEDED");
    expect(r.toolCalls[0]).toMatchObject({ name: "plan_ppc_launch", error: expect.stringMatching(/no disponible para Agente CFO/) });
    // Both results go back in ONE user message, in call order.
    expect(lastToolResults(llm.requests[1]!).map((b) => b.tool_use_id)).toEqual(["t1", "t2"]);
  });

  it("nudges once when no tool is called, then fails", async () => {
    const llm = new ScriptedProvider(() => ({ content: [text("Creo que está bien.")], stopReason: "end_turn" }));
    const r = await new AgentRuntime({ llm, store: new MemoryRunStore(), clock: stepClock() }).run({ agent: "CFO", objective, context: ctx });
    expect(r.status).toBe("FAILED");
    expect(llm.requests).toHaveLength(2);
    expect(r.error).toMatch(/sin entregar submit_report.*Creo que está bien/);
  });

  it("refusals and truncation fail the run with the reason", async () => {
    const refusal = new ScriptedProvider(() => ({ content: [], stopReason: "refusal", stopDetails: { category: "cyber", explanation: "x" } }));
    const r1 = await new AgentRuntime({ llm: refusal, store: new MemoryRunStore(), clock: stepClock() }).run({ agent: "CFO", objective, context: ctx });
    expect(r1.error).toMatch(/declinó la tarea \(cyber\)/);
    const trunc = new ScriptedProvider(() => ({ content: [text("…")], stopReason: "max_tokens" }));
    const r2 = await new AgentRuntime({ llm: trunc, store: new MemoryRunStore(), clock: stepClock() }).run({ agent: "CFO", objective, context: ctx });
    expect(r2.error).toMatch(/max_tokens/);
  });

  it("stops after maxTurns", async () => {
    let n = 0;
    const llm = new ScriptedProvider(() => ({ content: [use(`t${++n}`, "calculate_unit_economics", {})], stopReason: "tool_use" }));
    const r = await new AgentRuntime({ llm, store: new MemoryRunStore(), clock: stepClock() }).run({ agent: "CFO", objective, context: ctx });
    expect(r.status).toBe("FAILED");
    expect(r.turns).toBe(12);
    expect(r.error).toMatch(/Sin informe tras 12 turnos/);
  });

  it("provider exceptions fail the run and are persisted", async () => {
    const llm: LlmProvider = { mode: "LIVE", model: "x", createMessage: async () => { throw new Error("overloaded"); } };
    const store = new MemoryRunStore();
    const r = await new AgentRuntime({ llm, store, clock: stepClock() }).run({ agent: "CFO", objective, context: ctx });
    expect(r.error).toBe("Error del proveedor LLM: overloaded");
    expect(store.get(r.runId).finish?.status).toBe("FAILED");
  });

  it("consult targets are restricted and children cannot consult further", async () => {
    const llm = new ScriptedProvider((req, turn) => {
      if (req.agent.kind === "CFO") return { content: [use("c1", "submit_report", report(["n/a"]))], stopReason: "tool_use" };
      if (turn === 1) return { content: [use("h1", "consult_agent", { agent: "LISTING", question: "¿Pregunta no permitida aquí?" }), use("h2", "consult_agent", { agent: "CFO", question: "¿Cuánta caja necesita el lote?" })], stopReason: "tool_use" };
      return { content: [use("h3", "submit_report", report(["h2"]))], stopReason: "tool_use" };
    });
    const r = await new AgentRuntime({ llm, store: new MemoryRunStore(), clock: stepClock() }).run({ agent: "HUNTER", objective, context: ctx });
    expect(r.toolCalls[0]!.error).toMatch(/Consulta inválida/);
    // The CFO child keeps citing invalid evidence → it fails, and Hunter receives the failure as a tool error.
    expect(r.toolCalls[1]!.error).toMatch(/Agente CFO no pudo responder/);
    const cfoReq = llm.requests.find((q) => q.agent.kind === "CFO")!;
    expect(cfoReq.tools.map((t) => t.name)).not.toContain("consult_agent");
    expect(r.children[0]!.agent).toBe("CFO");
  });
});

describe("queued runs (F9)", () => {
  it("claims a QUEUED run instead of creating one, and a run is executed at most once", async () => {
    const store = new MemoryRunStore();
    const rt = new AgentRuntime({ llm: new SandboxProvider(), store, clock: stepClock() });
    const ctx = await sandboxContext(AS_OF);
    const queued = await store.queueRun({
      agent: "CFO", parentRunId: null, task: objective, input: { objective, queued: true }, mode: "SANDBOX", model: "m", policyVersion: "p",
      projectId: null, productId: null, evaluationId: null, startedAt: new Date(AS_OF),
    });
    expect(store.get(queued).status).toBe("QUEUED");
    const r = await rt.run({ agent: "CFO", objective, context: ctx }, undefined, { runId: queued });
    expect(r.runId).toBe(queued);
    expect(store.runs.size).toBe(1);
    expect(store.get(queued)).toMatchObject({ status: "SUCCEEDED", mode: "SANDBOX" });
    expect(store.get(queued).messages.length).toBeGreaterThan(2);
    await expect(rt.run({ agent: "CFO", objective, context: ctx }, undefined, { runId: queued })).rejects.toThrow(/not QUEUED/);
  });
});

describe("tool specs and brief", () => {
  it("every agent exposes object schemas and ends with submit_report", () => {
    const rt = new AgentRuntime({ llm: new SandboxProvider(), store: new MemoryRunStore(), clock: stepClock() });
    for (const agent of DEPARTMENT_AGENTS) {
      const specs = rt.toolSpecs(AGENT_DEFINITIONS[agent], 0);
      expect(specs[specs.length - 1]!.name).toBe("submit_report");
      for (const s of specs) expect(s.input_schema.type).toBe("object");
      expect(specs.some((s) => s.name === "consult_agent")).toBe(AGENT_DEFINITIONS[agent].consults.length > 0);
      expect(rt.toolSpecs(AGENT_DEFINITIONS[agent], 1).some((s) => s.name === "consult_agent")).toBe(false);
    }
    const submit = rt.toolSpecs(AGENT_DEFINITIONS.CFO, 0).at(-1)!.input_schema as { required: string[] };
    expect(submit.required).toEqual(expect.arrayContaining(["summary", "recommendation", "findings", "metrics"]));
  });

  it("the brief is stable (cache-friendly) and summarises without dumping the data", async () => {
    const c = await sandboxContext(AS_OF);
    const a = renderBrief({ agent: "HUNTER", objective, context: c });
    expect(renderBrief({ agent: "HUNTER", objective, context: c })).toBe(a);
    expect(a).toContain('"supplierQuotes":["Ningbo HomeWare Co.","Shenzhen SiliTech","Xiamen PackPro (DDP)"]');
    expect(a).not.toContain("Ruined my work bag");
  });
});

describe("monotonicClock", () => {
  it("never repeats or goes back in time", async () => {
    const { monotonicClock } = await import("../src/index.js");
    const times = [5, 5, 5, 3, 10].map((t) => new Date(t));
    let i = 0;
    const clock = monotonicClock(() => times[i++]!);
    expect([clock(), clock(), clock(), clock(), clock()].map((d) => d.getTime())).toEqual([5, 6, 7, 8, 10]);
  });
});
