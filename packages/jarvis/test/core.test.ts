import type Anthropic from "@anthropic-ai/sdk";
import { AgentRuntime, AnthropicProvider, OpenAIProvider, MemoryRunStore, SandboxProvider, type BetaMessagesClient } from "@evolvix/agents";
import { describe, expect, it } from "vitest";
import { EventChannel, JarvisCore, LiveJarvisLlm, SandboxJarvisLlm, type AgentDispatchPort, type JarvisEvent } from "../src/index.js";
import { AS_OF, sandboxJarvis, silicone, stepClock } from "./helpers.js";

const ORDER = "Analiza el nicho de contenedores de silicona para USA y Europa, dime si pasa nuestros 12 filtros y prepárame el escandallo";

async function collect(it: AsyncIterable<JarvisEvent>) {
  const out: JarvisEvent[] = [];
  for await (const e of it) out.push(e);
  return out;
}

describe("JarvisCore · SANDBOX", () => {
  it("routes, delegates in parallel, proposes HOLD and streams a grounded answer", async () => {
    const { core, store, data } = await sandboxJarvis();
    const events = await collect(core.chat({ message: ORDER, conversationId: "c1" }));

    expect(events[0]).toMatchObject({ type: "turn.started", runId: "run_0001", mode: "SANDBOX", conversationId: "c1" });
    const last = events[events.length - 1]!;
    expect(last).toMatchObject({ type: "turn.finished", status: "SUCCEEDED", error: null });
    if (last.type !== "turn.finished") throw new Error("unreachable");

    const tools = events.flatMap((e) => (e.type === "tool.finished" ? [e.name] : []));
    expect(tools).toEqual(["search_memory", "find_products", "get_evaluation", "search_memory", "delegate", "propose_decision"]);

    const started = events.flatMap((e) => (e.type === "agent.started" ? [[e.agent, e.parentRunId]] : []));
    expect(started).toEqual([["HUNTER", "run_0001"], ["SOURCING", "run_0001"], ["CFO", "run_0001"], ["COMPLIANCE", "run_0002"]]);
    // Every agent finishes after it starts; agent tool progress is streamed.
    for (const e of events.filter((x) => x.type === "agent.started")) {
      const i = events.indexOf(e);
      expect(events.findIndex((x, j) => j > i && x.type === "agent.finished" && x.runId === (e as { runId: string }).runId)).toBeGreaterThan(i);
    }
    expect(events.filter((e) => e.type === "agent.tool").length).toBeGreaterThan(8);

    const proposals = events.filter((e) => e.type === "proposal");
    expect(proposals).toHaveLength(1);
    expect(last.proposals[0]).toMatchObject({ type: "HOLD", productName: silicone(data).name, basis: { verdict: "PASS", score: 78.64 } });
    expect(last.proposals[0]!.basis.agents.map((a) => a.agent)).toEqual(["HUNTER", "SOURCING", "CFO"]);

    // Level 2: Sourcing + CFO reach Jarvis through the Head of Product & Supply Chain (one Supply Brief)
    const briefs = events.flatMap((e) => (e.type === "manager.brief" ? [e.brief] : []));
    expect(briefs).toHaveLength(1);
    expect(briefs[0]).toMatchObject({ managerKey: "HEAD_PRODUCT_SUPPLY", productName: silicone(data).name, notConsulted: ["COMPLIANCE"] });
    expect(briefs[0]!.sources.map((x) => x.agent)).toEqual(["SOURCING", "CFO"]);
    expect(last.proposals[0]!.basis.supply).toEqual({ recommendation: briefs[0]!.recommendation, headline: briefs[0]!.headline });
    const delegateOut = store.get("run_0001").messages.find((m) => m.toolName === "delegate")!.content as { output: { reports: Array<{ agent: string; via: string | null; findings: unknown[] }> } };
    expect(delegateOut.output.reports.filter((r) => r.via === "HEAD_PRODUCT_SUPPLY").map((r) => [r.agent, r.findings.length])).toEqual([["SOURCING", 0], ["CFO", 0]]);
    expect(last.answer).toContain("**Head of Product & Supply Chain**");

    // The final streamed text is exactly the answer; numbers come from the tools.
    const afterLastTool = events.slice(events.map((e) => e.type).lastIndexOf("tool.finished") + 1);
    const streamed = afterLastTool.flatMap((e) => (e.type === "text" ? [e.delta] : [])).join("");
    expect(streamed).toBe(last.answer);
    expect(last.answer).toContain("Gatekeeper **78,6/100 → PASS**");
    expect(last.answer).toContain("margen 39,3 %, ROI 180 %");
    expect(last.answer).toContain("- AMAZON_DE: 26,99 € → beneficio");
    expect(last.answer).toContain("**Propuesta para tu decisión: En espera.**");
    expect(last.answer).toContain("$10,904.36"); // CFO batch cash need (hand-verified in the agents package)

    // Persistence: one JARVIS run (conversation, policy versions, output) + 4 child runs.
    const runs = [...store.runs.values()];
    const jr = store.get("run_0001");
    expect(jr).toMatchObject({ agent: "JARVIS", conversationId: "c1", parentRunId: null, status: "SUCCEEDED", policyVersion: "evolvix-jarvis-2026.12+evolvix-agents-2026.12+evolvix-2026.12" });
    expect((jr.finish!.output as { delegated: unknown[] }).delegated).toHaveLength(3);
    expect(jr.messages.filter((m) => m.role === "tool").map((m) => m.toolName)).toEqual(tools);
    expect(runs.filter((r) => r.agent !== "JARVIS").map((r) => [r.agent, r.parentRunId, r.status])).toEqual([
      ["HUNTER", "run_0001", "SUCCEEDED"], ["SOURCING", "run_0001", "SUCCEEDED"], ["CFO", "run_0001", "SUCCEEDED"], ["COMPLIANCE", "run_0002", "SUCCEEDED"],
    ]);
  });

  it("F9: with an agent dispatch port the delegation goes through it (queue) and the proposal is the same", async () => {
    const inline = await sandboxJarvis();
    const ref = await inline.core.ask({ message: ORDER, conversationId: "ref" });
    const { data, store, memory } = await sandboxJarvis();
    const calls: Array<{ agents: string[]; parentRunId: string }> = [];
    const agentDispatch: AgentDispatchPort = {
      async dispatch(tasks, parentRunId, emit) {
        calls.push({ agents: tasks.map((t) => t.agent), parentRunId });
        // stands in for the worker: the same runtime, outside the turn
        const rt = new AgentRuntime({ llm: new SandboxProvider(), store, clock: stepClock() });
        return Promise.all(tasks.map(async (t) => {
          const context = (await data.agentContext(t.evaluationId, AS_OF))!;
          const r = await rt.run({ agent: t.agent, objective: t.objective, context }, { runId: parentRunId, depth: 0 });
          emit({ type: "agent.finished", runId: r.runId, agent: t.agent, status: r.status, recommendation: r.report?.recommendation ?? null, summary: r.report?.summary ?? null, error: r.error });
          return { agent: t.agent, runId: r.runId, evaluationId: t.evaluationId, status: r.status, recommendation: r.report?.recommendation ?? null, confidence: r.report?.confidence ?? null, summary: r.report?.summary ?? null, report: r.report, error: r.error, consultations: [] };
        }));
      },
    };
    const core = new JarvisCore({ llm: new SandboxJarvisLlm(), agentLlm: new SandboxProvider(), store, data, memory, clock: stepClock(), agentDispatch });
    const r = await core.ask({ message: ORDER, conversationId: "q" });
    expect(calls).toEqual([{ agents: ["HUNTER", "SOURCING", "CFO"], parentRunId: r.runId }]);
    expect(r.status).toBe("SUCCEEDED");
    expect(r.proposals.map((p) => [p.type, p.evaluationId])).toEqual(ref.proposals.map((p) => [p.type, p.evaluationId]));
  });

  it("is deterministic: same order, same answer and proposals", async () => {
    const a = await (await sandboxJarvis()).core.ask({ message: ORDER, conversationId: "c" });
    const b = await (await sandboxJarvis()).core.ask({ message: ORDER, conversationId: "c" });
    expect(a.answer).toBe(b.answer);
    expect(a.proposals).toEqual(b.proposals);
  });

  it("the analysis is remembered and recalled in a later turn", async () => {
    const { core, memStore } = await sandboxJarvis();
    await core.ask({ message: ORDER, conversationId: "c" });
    const conv = memStore.entries.filter((e) => e.kind === "CONVERSATION");
    expect(conv).toHaveLength(1);
    expect(conv[0]!.content).toMatch(/^2026-12-06 · Análisis de Collapsible Silicone Food Storage Containers \(4-pack\) \(Gatekeeper 78\.64\/100, PASS\)\. Agente Hunter: Revisar; Agente Sourcing: Revisar; Agente CFO: Revisar\. Head of Supply: Collapsible .+\. Propuesta de Jarvis: En espera/);

    const r = await core.ask({ message: "¿Qué dijimos de los contenedores de silicona?", conversationId: "c" });
    expect(r.answer).toContain("**Memoria aplicada**");
    expect(r.answer).toContain("[Conversación] 2026-12-06 · Análisis de Collapsible Silicone");
  });

  it("Listing and Media Buyer reach Jarvis through the Head of Growth & Launch (one Growth Brief)", async () => {
    const { core, store, data } = await sandboxJarvis();
    const events = await collect(core.chat({ message: "Prepara el lanzamiento de los contenedores de silicona: listing y campañas PPC", conversationId: "g" }));
    const last = events[events.length - 1]!;
    if (last.type !== "turn.finished") throw new Error("unreachable");
    const briefs = events.flatMap((e) => (e.type === "manager.brief" ? [e.brief] : []));
    expect(briefs.map((b) => b.managerKey)).toEqual(["HEAD_GROWTH"]);
    const g = briefs[0]!;
    if (g.managerKey !== "HEAD_GROWTH") throw new Error("unreachable");
    expect(g.productName).toBe(silicone(data).name);
    expect(g.sources.map((x) => x.agent)).toEqual(["LISTING", "MEDIA_BUYER"]);
    expect(g.keyFigures.breakEvenAcos).toBeGreaterThan(g.keyFigures.expectedAcos!);
    expect(g.keyFigures.budgetShareOfInventory).toBeGreaterThan(0);
    const delegateOut = store.get("run_0001").messages.find((m) => m.toolName === "delegate")!.content as { output: { reports: Array<{ agent: string; via: string | null; findings: unknown[]; artifacts: unknown[] }> } };
    const viaGrowth = delegateOut.output.reports.filter((r) => r.via === "HEAD_GROWTH");
    expect(viaGrowth.map((r) => [r.agent, r.findings.length])).toEqual([["LISTING", 0], ["MEDIA_BUYER", 0]]);
    expect(viaGrowth.every((r) => r.artifacts.length > 0)).toBe(true); // the listing draft and PPC plan stay visible
    expect(last.answer).toContain("**Head of Growth & Launch**");
    expect(last.answer).toMatch(/ACOS esperado [\d,]+ % frente a equilibrio [\d,]+ %/);
  });

  it("remember: stores the CEO's criterion and is honest about the Gatekeeper policy", async () => {
    const { core, memory } = await sandboxJarvis();
    const r = await core.ask({ message: "Recuerda que el margen mínimo para suplementos es 35 %", conversationId: "c" });
    expect(r.toolCalls.map((c) => c.name)).toEqual(["search_memory", "remember"]);
    expect(r.answer).toContain("Anotado en memoria como **Criterio de riesgo**: «El margen mínimo para suplementos es 35 %».");
    expect(r.answer).toContain("siguen en la política evolvix-2026.12");
    const hits = await memory.recall("margen mínimo suplementos");
    expect(hits[0]!.content).toBe("El margen mínimo para suplementos es 35 %");
  });

  it("briefing and pipeline turns answer from the data; unknown products are not guessed", async () => {
    const { core } = await sandboxJarvis();
    const b = await core.ask({ message: "Buenos días, ¿qué hay hoy?", conversationId: "c" });
    expect(b.answer).toContain("**Briefing 2026-12-06** — 2 producto(s) esperan tu decisión");
    const p = await core.ask({ message: "¿Cómo va el pipeline?", conversationId: "c" });
    expect(p.answer).toContain("**Pipeline**: 4 producto(s) — Pendiente de decisión 2 · Rechazado 2.");
    expect(b.answer).not.toContain("Alertas de mercado");
    const u = await core.ask({ message: "Analiza los drones plegables", conversationId: "c" });
    expect(u.delegated).toEqual([]);
    expect(u.answer).toContain("No identifico el producto");
  });

  it("bulk analysis: the whole pipeline through 4 rounds and the stress scenarios, ranked; nothing moves", async () => {
    const { core } = await sandboxJarvis();
    const r = await core.ask({ message: "¿Qué productos aguantan una guerra de precios? Dame el ranking", conversationId: "c" });
    expect(r.answer).toContain("**Análisis masivo del pipeline** — 4 producto(s) por 4 rondas y 7 escenarios de estrés: **2 finalista(s)**.");
    expect(r.answer).toContain("- Ronda 1 · Filtro duro (knockouts del Gatekeeper): 4 → 2");
    // the neck fan needs ≥ $36.19 — the same floor the CFO computes with its price-sensitivity tool
    expect(r.answer).toMatch(/Bladeless Rechargeable Neck Fan.*necesita precio ≥ 36,19 USD/);
    expect(r.answer).not.toContain("No identifico el producto");
    expect(r.delegated).toEqual([]);
    expect(r.proposals).toEqual([]);
  });

  it("the briefing includes the active market alerts of the sync jobs, most severe first", async () => {
    const { core, data } = await sandboxJarvis();
    const gummies = data.products.find((p) => p.name.startsWith("Magnesium"))!;
    data.alerts.push(
      { id: "a1", severity: "INFO", kind: "BSR_WORSENED", status: "OPEN", title: "El BSR empeora un 45,0 %", body: "", productId: gummies.productId, productName: gummies.name, marketplace: "AMAZON_US", lastSeenAt: "2026-12-06T08:00:00Z" },
      { id: "a2", severity: "CRITICAL", kind: "AMAZON_RETAIL_ENTERED", status: "ACKNOWLEDGED", title: "Amazon Retail vende en Magnesium Glycinate Gummies 60ct (AMAZON_US)", body: "", productId: gummies.productId, productName: gummies.name, marketplace: "AMAZON_US", lastSeenAt: "2026-12-06T08:00:00Z" },
    );
    const b = await core.ask({ message: "Dame el briefing", conversationId: "c" });
    expect(b.answer).toContain("**Alertas de mercado**\n- 🔴 Amazon Retail vende en Magnesium Glycinate Gummies 60ct (AMAZON_US) (vista)\n- 🔵 El BSR empeora un 45,0 %");
  });

  it("research orders launch a swarm mission (no department agents) and the status reads the Managers' briefs", async () => {
    const launched: Array<{ query: string }> = [];
    const missions = {
      async launch(query: string) { launched.push({ query }); return { missionId: "mis_1", mode: "inline", niche: "accesorios para mascotas", keywords: ["pet accessories"], markets: ["US", "UK", "DE"], projectId: null }; },
      async recent() {
        return [{ missionId: "mis_1", query: "Investiga mascotas", status: "SUCCEEDED", createdAt: AS_OF.toISOString(), briefHeadline: "8 oportunidades tras cruzar 5 fuentes", headline: "Propongo validar 1",
          opportunities: 8, conflicts: 3, proposals: [{ opportunityKey: "k1", name: "Self-Cleaning Brush", action: "VALIDATE" as const, score: 0.91, reason: "r" }, { opportunityKey: "k2", name: "GPS Collar", action: "DISCARD" as const, score: 0.36, reason: "r" }] }];
      },
    };
    const { data, store, memory } = await sandboxJarvis();
    const core = new JarvisCore({ llm: new SandboxJarvisLlm(), agentLlm: new SandboxProvider(), store, data, memory, clock: stepClock(), missions });
    const events = await collect(core.chat({ message: "Investiga el nicho de accesorios para mascotas en USA y Europa", conversationId: "m" }));
    const last = events[events.length - 1]!;
    if (last.type !== "turn.finished") throw new Error("unreachable");
    expect(events.flatMap((e) => (e.type === "tool.finished" ? [e.name] : []))).toEqual(["search_memory", "launch_mission"]);
    expect(events.some((e) => e.type === "agent.started")).toBe(false);
    expect(events.find((e) => e.type === "mission.launched")).toMatchObject({ missionId: "mis_1", keywords: ["pet accessories"] });
    expect(launched).toEqual([{ query: "Investiga el nicho de accesorios para mascotas en USA y Europa" }]);
    expect(last.answer).toContain("**Misión desplegada**");
    expect(last.answer).toContain("/sala-de-juntas?mission=mis_1");

    const status = await core.ask({ message: "¿Cómo va el enjambre?", conversationId: "m" });
    expect(status.toolCalls.map((c) => c.name)).toEqual(["search_memory", "swarm_status"]);
    expect(status.answer).toContain("- Validar: Self-Cleaning Brush (91)");
    expect(status.answer).toContain("- Descartar: GPS Collar");
  });

  it("project questions read the Director's plan (no department agents): figures, desk issues and the CEO's next steps", async () => {
    const { core, data } = await sandboxJarvis();
    const snapshot = {
      planId: "dp_1", planDate: "2026-12-06", status: "CONDICIONAL", headline: "Plan condicional para Contenedores plegables", budgetEur: 6000,
      chosen: {
        productId: silicone(data).productId, name: "Contenedores plegables", marketplace: "AMAZON_US", units: 936, moq: 1000,
        investment: { productEur: 6000, ppcEur: 2489.4, launchExtrasEur: 622, totalEur: 9111.4 },
        scenarios: [
          { key: "CONSERVATIVE", label: "Conservador", profitEur: 3255.2, roi: 0.357, paybackDate: "2027-07-01", afterTaxEur: 2441.4 },
          { key: "BASE", label: "Base", profitEur: 4361, roi: 0.495, paybackDate: "2027-05-25", afterTaxEur: 3270.75 },
        ],
        conditions: ["Negociar el MOQ a 936 uds"], risks: ["Tapas que gotean"],
        desk: { headline: "6 departamentos y 8 agentes", status: "ATENCION", blockers: [], departments: [
          { name: "Marca y Legal", status: "ATENCION", agents: [{ name: "Agente de Marca", status: "ATENCION", summary: "USPTO con abogado de EE. UU." }] },
          { name: "Impuestos", status: "OK", agents: [{ name: "Agente Fiscal", status: "OK", summary: "Amazon recauda el sales tax" }] },
        ] },
        actions: [
          { date: "2026-12-01", step: "Paso pasado", owner: "CEO", kind: "PAGO", costEur: 10, agent: null },
          { date: "2026-12-06", step: "Pagar las muestras", owner: "CEO", kind: "PAGO", costEur: 150, agent: null },
          { date: "2026-12-07", step: "Validar las muestras", owner: "SISTEMA", kind: "REVISION", costEur: null, agent: null },
          { date: "2026-12-23", step: "Pagar el depósito del 30 %", owner: "CEO", kind: "PAGO", costEur: 1700, agent: null },
        ],
      },
    };
    Object.assign(data, { projectPlan: async () => snapshot });
    const r = await core.ask({ message: "¿Cómo va el proyecto de la primera inversión?", conversationId: "p" });
    expect(r.toolCalls.map((c) => c.name)).toEqual(["search_memory", "project_plan"]);
    expect(r.delegated).toEqual([]);
    expect(r.proposals).toEqual([]);
    expect(r.answer).toContain("**Primera inversión** (plan del Director, 2026-12-06) — Plan condicional para Contenedores plegables");
    expect(r.answer).toContain("= **9.111 €**");
    expect(r.answer).toContain("- Base: 4.361 € (ROI 50 %) → 3.271 € después de impuestos · caja recuperada 2027-05-25");
    expect(r.answer).toContain("- 🟠 Marca y Legal · Agente de Marca: USPTO con abogado de EE. UU.");
    expect(r.answer).not.toContain("Agente Fiscal");
    expect(r.answer).toContain("**Lo próximo que te toca**\n- 2026-12-06 · Pagar las muestras (150 €)\n- 2026-12-23 · Pagar el depósito del 30 % (1.700 €)");
    expect(r.answer).not.toContain("Paso pasado");
    expect(r.answer).toContain("Nadie puede garantizar las ventas");

    const none = await sandboxJarvis();
    const n = await none.core.ask({ message: "¿Cómo va el proyecto?", conversationId: "q" });
    expect(n.answer).toContain("No pude leer el plan del Director");
  });

  it("without the swarm port the mission tool fails explicitly", async () => {
    const { core } = await sandboxJarvis();
    const r = await core.ask({ message: "Investiga el nicho de utensilios de cocina", conversationId: "x" });
    expect(r.answer).toContain("No pude desplegar el enjambre: El enjambre no está disponible");
  });

  it("focus product: delegates on it without name matching", async () => {
    const { core, data } = await sandboxJarvis();
    const chair = data.products.find((p) => p.name.startsWith("Ergonomic"))!;
    const r = await core.ask({ message: "Prepárame el listing", conversationId: "c", focusEvaluationId: chair.evaluations[0]!.id });
    expect(r.toolCalls.map((c) => c.name)).toEqual(["search_memory", "get_evaluation", "search_memory", "delegate"]);
    expect(r.delegated.map((d) => [d.agent, d.evaluationId])).toEqual([["LISTING", chair.evaluations[0]!.id]]);
    // No Cerebro/Magnet keywords for the chair → the Listing agent says so instead of inventing.
    expect(r.delegated[0]!.status).toBe("FAILED");
    expect(r.answer).toContain("**Agente Listing** · no completó su análisis");
    expect(r.proposals).toEqual([]); // the chair is REJECTED, nothing to propose
  });
});

// ─── LIVE path with a scripted streaming client ────────────────────────────────
function msg(content: unknown[], stop: string, extra: Record<string, unknown> = {}): Anthropic.Beta.BetaMessage {
  return {
    id: `msg_${Math.random().toString(36).slice(2)}`, type: "message", role: "assistant", model: "test-model", content, stop_reason: stop,
    stop_sequence: null, usage: { input_tokens: 10, output_tokens: 5, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 }, ...extra,
  } as unknown as Anthropic.Beta.BetaMessage;
}

function scriptedClient(script: Array<(params: Anthropic.Beta.MessageCreateParamsNonStreaming) => Anthropic.Beta.BetaMessage>) {
  const seen: Anthropic.Beta.MessageCreateParamsNonStreaming[] = [];
  const client: BetaMessagesClient = {
    beta: {
      messages: {
        create: async () => { throw new Error("Jarvis must stream"); },
        stream(params) {
          seen.push(structuredClone(params));
          const m = script[seen.length - 1]!(params);
          const listeners: Array<(d: string, s: string) => void> = [];
          return {
            on: (_e: "text", l: (d: string, s: string) => void) => { listeners.push(l); },
            finalMessage: async () => {
              for (const b of m.content) if (b.type === "text") for (const part of b.text.match(/.{1,5}/gs) ?? []) listeners.forEach((l) => l(part, ""));
              return m;
            },
          };
        },
      },
    },
  };
  return { client, seen };
}

describe("JarvisCore · LIVE adapter (scripted client)", () => {
  it("streams text, validates tool input, delegates and finishes with the model's text", async () => {
    const { data, memory } = await sandboxJarvis();
    const evalId = silicone(data).evaluations[0]!.id;
    const { client, seen } = scriptedClient([
      () => msg([{ type: "text", text: "Reviso el pipeline." }, { type: "tool_use", id: "tu1", name: "pipeline_overview", input: {} }], "tool_use"),
      () => msg([{ type: "tool_use", id: "tu2", name: "delegate", input: { tasks: [] } }], "tool_use"),
      () => msg([{ type: "tool_use", id: "tu3", name: "delegate", input: { tasks: [{ agent: "CFO", objective: "Escandallo del lote", evaluationId: evalId }] } }], "tool_use"),
      () => msg([{ type: "text", text: "Margen 39,3 % según el CFO." }], "end_turn"),
    ]);
    const store = new MemoryRunStore();
    const core = new JarvisCore({
      llm: new LiveJarvisLlm(new AnthropicProvider({ model: "test-model", client })), agentLlm: new SandboxProvider(),
      store, data, memory, clock: stepClock(),
    });
    const events = await collect(core.chat({ message: "¿Cuánta caja necesita el lote de silicona?", conversationId: "c", history: [{ role: "user", text: "hola" }, { role: "assistant", text: "Hola, CEO." }] }));
    const last = events[events.length - 1]!;
    expect(last).toMatchObject({ type: "turn.finished", status: "SUCCEEDED", answer: "Margen 39,3 % según el CFO." });

    const p = seen[0]!;
    expect(p.model).toBe("test-model");
    expect(p.thinking).toEqual({ type: "adaptive" });
    expect((p.system as Array<{ cache_control?: unknown }>)[0]!.cache_control).toEqual({ type: "ephemeral" });
    expect(p.tools!.map((t) => (t as { name: string }).name).sort()).toEqual(["daily_briefing", "delegate", "find_products", "get_evaluation", "launch_mission", "pipeline_overview", "project_plan", "propose_decision", "remember", "search_memory", "stress_portfolio", "swarm_status"]);
    expect(p.messages.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
    expect(p.messages[2]!.content as string).toContain("Producto en foco: ninguno.");

    // The invalid delegate input came back as an is_error tool_result.
    const third = seen[2]!.messages[seen[2]!.messages.length - 1]!.content as Array<{ is_error?: boolean; content: string }>;
    expect(third[0]!.is_error).toBe(true);
    expect(third[0]!.content).toContain("Entrada inválida para delegate");

    expect(events.filter((e) => e.type === "text").map((e) => (e as { delta: string }).delta).join("")).toBe("Reviso el pipeline.Margen 39,3 % según el CFO.");
    const cfo = [...store.runs.values()].find((r) => r.agent === "CFO")!;
    expect(cfo.parentRunId).toBe("run_0001");
    expect(store.get("run_0001")).toMatchObject({ mode: "LIVE", model: "test-model", finish: { tokensIn: 40, tokensOut: 20 } });
  });

  it("the same LIVE turn on OpenAI: streamed SSE, function calls, tool messages and the final answer", async () => {
    const { data, memory } = await sandboxJarvis();
    const evalId = silicone(data).evaluations[0]!.id;
    const bodies: Array<{ messages: Array<{ role: string; tool_call_id?: string; content?: string | null }>; tools: unknown[] }> = [];
    const turn = (chunks: unknown[]) => {
      const bytes = new TextEncoder().encode(chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("") + "data: [DONE]\n\n");
      let done = false;
      return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({}), text: async () => "", body: { getReader: () => ({ read: async () => (done ? { done: true } : ((done = true), { done: false, value: bytes })) }) } };
    };
    const script = [
      [{ id: "a", model: "served", choices: [{ delta: { content: "Reviso." , tool_calls: [{ index: 0, id: "c1", function: { name: "pipeline_overview", arguments: "{}" } }] }, finish_reason: "tool_calls" }] }],
      [{ id: "b", model: "served", choices: [{ delta: { tool_calls: [{ index: 0, id: "c2", function: { name: "delegate", arguments: JSON.stringify({ tasks: [{ agent: "CFO", objective: "Escandallo", evaluationId: evalId }] }) } }] }, finish_reason: "tool_calls" }] }],
      [{ id: "c", model: "served", choices: [{ delta: { content: "Margen según el CFO." }, finish_reason: "stop" }] }, { id: "c", choices: [], usage: { prompt_tokens: 30, completion_tokens: 9 } }],
    ];
    const fetch = async (_url: string, init: { body?: string }) => { bodies.push(JSON.parse(init.body ?? "{}")); return turn(script[bodies.length - 1]!); };
    const core = new JarvisCore({ llm: new LiveJarvisLlm(new OpenAIProvider({ model: "chat-model", apiKey: "sk-test", fetch })), agentLlm: new SandboxProvider(), store: new MemoryRunStore(), data, memory, clock: stepClock() });
    const events = await collect(core.chat({ message: "¿Cuánta caja necesita el lote de silicona?", conversationId: "o" }));
    expect(events[events.length - 1]).toMatchObject({ type: "turn.finished", status: "SUCCEEDED", answer: "Margen según el CFO." });
    expect(events.filter((e) => e.type === "text").map((e) => (e as { delta: string }).delta).join("")).toBe("Reviso.Margen según el CFO.");
    expect(bodies[0]!.messages[0]!.role).toBe("system");
    expect(bodies[0]!.tools.length).toBe(12);
    const last = bodies[2]!.messages;
    expect(last.filter((m) => m.role === "tool").map((m) => m.tool_call_id)).toEqual(["c1", "c2"]);
    expect(events.some((e) => e.type === "agent.finished")).toBe(true);
  });

  it("refusal and max_tokens fail the turn explicitly", async () => {
    const { data, memory } = await sandboxJarvis();
    for (const [stop, extra, error] of [
      ["refusal", { stop_details: { type: "refusal", category: "cyber", explanation: "no" } }, "El modelo declinó la petición (cyber): no"],
      ["max_tokens", {}, "Respuesta truncada por max_tokens."],
    ] as const) {
      const { client } = scriptedClient([() => msg([], stop, extra)]);
      const core = new JarvisCore({ llm: new LiveJarvisLlm(new AnthropicProvider({ model: "m", client })), agentLlm: new SandboxProvider(), store: new MemoryRunStore(), data, memory, clock: stepClock() });
      const r = await core.ask({ message: "hola", conversationId: "c" });
      expect(r).toMatchObject({ status: "FAILED", error });
    }
  });
});

describe("EventChannel", () => {
  it("delivers queued and awaited items in order, then ends; failures reject", async () => {
    const ch = new EventChannel<number>();
    ch.push(1);
    const p = collectN(ch);
    ch.push(2);
    ch.close();
    ch.push(3);
    expect(await p).toEqual([1, 2]);
    const bad = new EventChannel<number>();
    const q = collectN(bad);
    bad.fail(new Error("boom"));
    await expect(q).rejects.toThrow("boom");
  });
});

async function collectN(ch: AsyncIterable<number>) {
  const out: number[] = [];
  for await (const x of ch) out.push(x);
  return out;
}

void AS_OF;
