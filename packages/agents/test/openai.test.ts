import { describe, expect, it } from "vitest";
import { OpenAIProvider, probeOpenAI, toOpenAIMessages, type FetchResponseLike, type MessageParam, type ModelRequest } from "../src/index.js";

const json = (body: unknown, status = 200, headers: Record<string, string> = {}): FetchResponseLike => ({
  ok: status < 400, status, headers: { get: (n) => headers[n.toLowerCase()] ?? null }, json: async () => body, text: async () => JSON.stringify(body), body: null,
});
const sse = (events: unknown[]): FetchResponseLike => {
  const text = events.map((e) => `data: ${typeof e === "string" ? e : JSON.stringify(e)}\n\n`).join("");
  const bytes = new TextEncoder().encode(text);
  // split in uneven pieces: a line may arrive in two chunks
  const parts = [bytes.slice(0, 37), bytes.slice(37, 120), bytes.slice(120)];
  let i = 0;
  return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({}), text: async () => text, body: { getReader: () => ({ read: async () => (i < parts.length ? { done: false, value: parts[i++] } : { done: true }) }) } };
};

const req: ModelRequest = {
  system: "Eres el CFO.",
  maxTokens: 2000,
  effort: "high",
  tools: [{ name: "unit_economics", description: "Calcula", input_schema: { type: "object", properties: { price: { type: "number" } } } }],
  messages: [
    { role: "user", content: "Analiza" },
    { role: "assistant", content: [{ type: "thinking", thinking: "x", signature: "s" }, { type: "text", text: "Calculo." }, { type: "tool_use", id: "call_1", name: "unit_economics", input: { price: 24.99 } }] },
    { role: "user", content: [{ type: "tool_result", tool_use_id: "call_1", content: [{ type: "text", text: "{\"margin\":0.33}" }] }, { type: "text", text: "Sigue" }] },
  ] as MessageParam[],
};

describe("OpenAIProvider (mejora OpenAI)", () => {
  it("translates the conversation: tools as functions, tool results as tool messages, thinking dropped", () => {
    const m = toOpenAIMessages(req.system, req.messages);
    expect(m).toEqual([
      { role: "system", content: "Eres el CFO." },
      { role: "user", content: "Analiza" },
      { role: "assistant", content: "Calculo.", tool_calls: [{ id: "call_1", type: "function", function: { name: "unit_economics", arguments: "{\"price\":24.99}" } }] },
      { role: "tool", tool_call_id: "call_1", content: "{\"margin\":0.33}" },
      { role: "user", content: "Sigue" },
    ]);
    const err = toOpenAIMessages("s", [{ role: "user", content: [{ type: "tool_result", tool_use_id: "c", content: "precio inválido", is_error: true }] }] as MessageParam[]);
    expect(err[1]).toEqual({ role: "tool", tool_call_id: "c", content: "ERROR: precio inválido" });
  });

  it("calls Chat Completions and maps tool calls, stop reason and usage back; reasoning effort only when enabled", async () => {
    const calls: Array<{ url: string; headers: Record<string, string>; body: Record<string, unknown> }> = [];
    const fetch = async (url: string, init: { headers: Record<string, string>; body?: string }) => {
      calls.push({ url, headers: init.headers, body: JSON.parse(init.body ?? "{}") });
      return json({
        id: "chatcmpl-1", model: "served-model",
        choices: [{ finish_reason: "tool_calls", message: { content: null, tool_calls: [{ id: "call_9", type: "function", function: { name: "unit_economics", arguments: "{\"price\":19.9}" } }] } }],
        usage: { prompt_tokens: 1200, completion_tokens: 80, prompt_tokens_details: { cached_tokens: 1000 } },
      });
    };
    const p = new OpenAIProvider({ model: "configured-model", apiKey: "sk-test", project: "proj_1", fetch });
    const res = await p.send(req);
    expect(calls[0]!.url).toBe("https://api.openai.com/v1/chat/completions");
    expect(calls[0]!.headers).toMatchObject({ authorization: "Bearer sk-test", "OpenAI-Project": "proj_1" });
    expect(calls[0]!.body).toMatchObject({ model: "configured-model", max_completion_tokens: 2000, tool_choice: "auto" });
    expect(calls[0]!.body.tools).toEqual([{ type: "function", function: { name: "unit_economics", description: "Calcula", parameters: req.tools[0]!.input_schema } }]);
    expect(calls[0]!.body).not.toHaveProperty("reasoning_effort");
    expect(res).toMatchObject({ id: "chatcmpl-1", model: "served-model", stopReason: "tool_use", usage: { inputTokens: 1200, outputTokens: 80, cacheReadTokens: 1000 } });
    expect(res.content).toEqual([{ type: "tool_use", id: "call_9", name: "unit_economics", input: { price: 19.9 } }]);
    await new OpenAIProvider({ model: "m", apiKey: "k", reasoning: true, fetch }).send({ ...req, effort: "max" });
    expect(calls[1]!.body.reasoning_effort).toBe("high");
  });

  it("retries 429 with Retry-After, never retries 400, and maps refusals and length", async () => {
    const waits: number[] = [];
    let n = 0;
    const fetch = async () => (++n === 1 ? json({ error: { message: "slow down" } }, 429, { "retry-after": "2" }) : json({ id: "x", model: "m", choices: [{ finish_reason: "length", message: { content: "corta" } }] }));
    const p = new OpenAIProvider({ model: "m", apiKey: "k", fetch, sleep: async (ms) => { waits.push(ms); } });
    const r = await p.send(req);
    expect(waits).toEqual([2000]);
    expect(r.stopReason).toBe("max_tokens");
    const bad = new OpenAIProvider({ model: "m", apiKey: "sk-secretsecret", fetch: async () => json({ error: { message: "bad key sk-secretsecret" } }, 401) });
    await expect(bad.send(req)).rejects.toThrow(/OPENAI_API_KEY/);
    const refusal = await new OpenAIProvider({ model: "m", apiKey: "k", fetch: async () => json({ id: "r", model: "m", choices: [{ finish_reason: "stop", message: { content: null, refusal: "No puedo." } }] }) }).send(req);
    expect(refusal.stopReason).toBe("refusal");
  });

  it("streams text deltas and assembles fragmented tool calls", async () => {
    const fetch = async () => sse([
      { id: "c1", model: "served", choices: [{ delta: { content: "Hola " } }] },
      { id: "c1", choices: [{ delta: { content: "CEO." } }] },
      { id: "c1", choices: [{ delta: { tool_calls: [{ index: 0, id: "call_a", function: { name: "daily_", arguments: "{\"da" } }] } }] },
      { id: "c1", choices: [{ delta: { tool_calls: [{ index: 0, function: { name: "briefing", arguments: "ys\":7}" } }] }, finish_reason: "tool_calls" }] },
      { id: "c1", choices: [], usage: { prompt_tokens: 10, completion_tokens: 5 } },
      "[DONE]",
    ]);
    const deltas: string[] = [];
    const r = await new OpenAIProvider({ model: "m", apiKey: "k", fetch }).stream(req, (d) => deltas.push(d));
    expect(deltas.join("")).toBe("Hola CEO.");
    expect(r.model).toBe("served");
    expect(r.stopReason).toBe("tool_use");
    expect(r.content).toEqual([{ type: "text", text: "Hola CEO.", citations: null }, { type: "tool_use", id: "call_a", name: "daily_briefing", input: { days: 7 } }]);
    expect(r.usage).toEqual({ inputTokens: 10, outputTokens: 5, cacheReadTokens: 0 });
  });

  it("probe: a free read-only call to the models endpoint (chat and embeddings models), never a prompt", async () => {
    const urls: string[] = [];
    const fetch = async (url: string, init: { method: string }) => { urls.push(`${init.method} ${url}`); return url.endsWith("/missing") ? json({ error: { message: "nope" } }, 404) : json({ id: url.split("/").pop() }); };
    expect(await probeOpenAI({ EVOLVIX_LLM_MODEL: "chat-x", OPENAI_API_KEY: "k", EVOLVIX_EMBEDDING_MODEL: "emb-y" }, fetch)).toMatch(/chat \(chat-x\) y el de embeddings \(emb-y\)/);
    expect(urls).toEqual(["GET https://api.openai.com/v1/models/chat-x", "GET https://api.openai.com/v1/models/emb-y"]);
    await expect(probeOpenAI({ EVOLVIX_LLM_MODEL: "missing", OPENAI_API_KEY: "k" }, fetch)).rejects.toThrow(/404/);
    await expect(probeOpenAI({ OPENAI_API_KEY: "k" }, fetch)).rejects.toThrow(/EVOLVIX_LLM_MODEL/);
  });
});

describe("probeOpenAI with a display name instead of an id", () => {
  it("suggests the chat model ids the key can use, closest first", async () => {
    const { probeOpenAI, rankModelIds } = await import("../src/index.js");
    const ids = ["gpt-6.3-astra", "gpt-6.2-sol", "gpt-6.2-sol-mini", "gpt-realtime", "text-embedding-3-small", "gpt-6-luna"];
    expect(rankModelIds("GPT-6.2 Sol", ids).slice(0, 2)).toEqual(["gpt-6.2-sol", "gpt-6.2-sol-mini"]);
    const fetchFn = async (url: string) => url.endsWith("/models")
      ? { ok: true, status: 200, json: async () => ({ data: ids.map((id) => ({ id })) }), text: async () => "" }
      : { ok: false, status: 404, json: async () => ({}), text: async () => JSON.stringify({ error: { message: "The model 'GPT-6.2 Sol' does not exist" } }) };
    await expect(probeOpenAI({ EVOLVIX_LLM_MODEL: "GPT-6.2 Sol", OPENAI_API_KEY: "sk-test-123456789" }, fetchFn as never)).rejects.toThrow(/tu clave puede usar: gpt-6.2-sol, gpt-6.2-sol-mini/);
  });
});
