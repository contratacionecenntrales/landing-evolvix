import { PLAYBOOKS, SandboxCannotReport, type PlayState } from "../sandbox/playbooks.js";
import type { ContentBlock, LlmProvider, LlmRequest, LlmResponse } from "./provider.js";

export const SANDBOX_MODEL = "sandbox-deterministic";

/**
 * Deterministic LLM stand-in for EVOLVIX_MODE=SANDBOX. It is stateless: each call rebuilds the
 * run state from the message history (tool_use ids and tool_result payloads), asks the agent's
 * playbook for the next tool call, and finally emits `submit_report` composed from tool outputs.
 */
export class SandboxProvider implements LlmProvider {
  readonly mode = "SANDBOX" as const;
  readonly model = SANDBOX_MODEL;

  async createMessage(req: LlmRequest): Promise<LlmResponse> {
    const book = PLAYBOOKS[req.agent.kind];
    const state = replay(req);
    const turn = state.calls.length + 1;
    const id = `msg_sbx_${req.agent.kind.toLowerCase()}_${turn}`;
    const respond = (content: ContentBlock[], stopReason: LlmResponse["stopReason"]): LlmResponse => ({
      id, model: SANDBOX_MODEL, content, stopReason, stopDetails: null, usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0 },
    });
    const text = (t: string): ContentBlock => ({ type: "text", text: t, citations: null });
    const toolUse = (name: string, input: unknown): ContentBlock => ({ type: "tool_use", id: `toolu_sbx_${req.agent.kind.toLowerCase()}_${turn}`, name, input });

    const lastResult = lastToolResult(req);
    if (lastResult?.name === "submit_report" && lastResult.isError) {
      return respond([text(`No puedo corregir el informe automáticamente: ${lastResult.content}`)], "end_turn");
    }

    let pos = 0;
    for (const step of book.steps) {
      const call = step(state);
      if (!call) continue;
      if (call.name === "consult_agent" && !state.canConsult) continue;
      if (pos < state.calls.length) { pos++; continue; }
      return respond([text(call.note), toolUse(call.name, call.input)], "tool_use");
    }
    try {
      const report = book.compose(state);
      return respond([text("Entrego el informe."), toolUse("submit_report", report)], "tool_use");
    } catch (e) {
      if (e instanceof SandboxCannotReport) return respond([text(e.message)], "end_turn");
      throw e;
    }
  }
}

interface ReplayedResult { id: string; name: string; isError: boolean; content: string }

function results(req: LlmRequest): ReplayedResult[] {
  const names = new Map<string, string>();
  const out: ReplayedResult[] = [];
  for (const m of req.messages) {
    if (typeof m.content === "string") continue;
    for (const b of m.content ?? []) {
      if (b.type === "tool_use") names.set(b.id, b.name);
      if (b.type === "tool_result") {
        const content = typeof b.content === "string" ? b.content : (b.content ?? []).map((x) => ("text" in x ? x.text : "")).join("");
        out.push({ id: b.tool_use_id, name: names.get(b.tool_use_id) ?? "?", isError: b.is_error === true, content });
      }
    }
  }
  return out;
}

function lastToolResult(req: LlmRequest): ReplayedResult | undefined {
  const all = results(req);
  return all[all.length - 1];
}

function replay(req: LlmRequest): PlayState {
  const state: PlayState = {
    ctx: req.context, canConsult: req.tools.some((t) => t.name === "consult_agent"), calls: [], outputs: {},
  };
  for (const r of results(req)) {
    if (r.name === "submit_report") continue;
    state.calls.push({ id: r.id, name: r.name, ok: !r.isError });
    if (r.isError) continue;
    const list = (state.outputs as Record<string, Array<{ id: string; output: unknown }>>)[r.name] ??= [];
    list.push({ id: r.id, output: JSON.parse(r.content) });
  }
  return state;
}
