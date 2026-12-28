import type { ContentBlock, LlmProvider, LlmRequest, LlmResponse, MessageParam, ModelRequest, TextSink, ToolSpec } from "./provider.js";

/**
 * LIVE provider on the OpenAI API (Chat Completions with function calling).
 *
 * The rest of the system speaks one internal format (messages with text / tool_use / tool_result blocks); this
 * adapter translates it to OpenAI's wire format and back, so the agent loop, the evidence checks and Jarvis do not
 * change. Plain `fetch` (injectable): no SDK, retries on 429/5xx honouring Retry-After, streaming over SSE.
 * The model id comes from configuration (EVOLVIX_LLM_MODEL): the code fixes none.
 */

export interface FetchResponseLike {
  ok: boolean;
  status: number;
  headers: { get(name: string): string | null };
  json(): Promise<unknown>;
  text(): Promise<string>;
  body?: { getReader(): { read(): Promise<{ done: boolean; value?: Uint8Array }> } } | null;
}
export type OpenAIFetch = (url: string, init: { method: string; headers: Record<string, string>; body?: string; signal?: AbortSignal }) => Promise<FetchResponseLike>;

export interface OpenAIProviderOptions {
  model: string;
  apiKey: string;
  /** OPENAI_BASE_URL (default https://api.openai.com/v1): also any compatible gateway. */
  baseUrl?: string;
  organization?: string;
  project?: string;
  /** Send `reasoning_effort` (only reasoning models accept it): EVOLVIX_LLM_REASONING=on. */
  reasoning?: boolean;
  fetch?: OpenAIFetch;
  /** Waits between retries (tests pass a no-op). */
  sleep?: (ms: number) => Promise<void>;
  maxRetries?: number;
  timeoutMs?: number;
}

type ChatToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };
export type ChatMessage =
  | { role: "system"; content: string }
  | { role: "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: ChatToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };

interface ChatCompletion {
  id: string;
  model: string;
  choices: Array<{ message: { content?: string | null; refusal?: string | null; tool_calls?: ChatToolCall[] }; finish_reason: string | null }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } };
}

export class OpenAIError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = "OpenAIError";
  }
}

const EFFORT: Record<ModelRequest["effort"], "low" | "medium" | "high"> = { low: "low", medium: "medium", high: "high", xhigh: "high", max: "high" };

/** Internal tool spec → OpenAI function tool. */
export function toOpenAITools(tools: ToolSpec[]) {
  return tools.map((t) => ({ type: "function" as const, function: { name: t.name, description: t.description ?? "", parameters: t.input_schema as Record<string, unknown> } }));
}

function resultText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map((c) => (c && typeof c === "object" && "text" in c ? String((c as { text: unknown }).text) : "")).join("\n");
  return content == null ? "" : JSON.stringify(content);
}

/** Internal conversation → OpenAI messages (tool results become `tool` messages right after the assistant call). */
export function toOpenAIMessages(system: string, messages: MessageParam[]): ChatMessage[] {
  const out: ChatMessage[] = [{ role: "system", content: system }];
  for (const m of messages) {
    if (typeof m.content === "string") {
      out.push(m.role === "assistant" ? { role: "assistant", content: m.content } : { role: "user", content: m.content });
      continue;
    }
    const blocks = (m.content ?? []) as unknown as Array<Record<string, unknown>>;
    if (m.role === "assistant") {
      const text = blocks.filter((b) => b.type === "text").map((b) => String(b.text ?? "")).join("");
      const calls: ChatToolCall[] = blocks.filter((b) => b.type === "tool_use").map((b) => ({
        id: String(b.id), type: "function", function: { name: String(b.name), arguments: JSON.stringify(b.input ?? {}) },
      }));
      out.push({ role: "assistant", content: text || null, ...(calls.length ? { tool_calls: calls } : {}) });
      continue;
    }
    for (const b of blocks.filter((x) => x.type === "tool_result")) {
      const text = resultText(b.content);
      out.push({ role: "tool", tool_call_id: String(b.tool_use_id), content: b.is_error ? `ERROR: ${text}` : text });
    }
    const text = blocks.filter((b) => b.type === "text").map((b) => String(b.text ?? "")).join("\n");
    if (text) out.push({ role: "user", content: text });
  }
  return out;
}

const STOP: Record<string, LlmResponse["stopReason"]> = { stop: "end_turn", tool_calls: "tool_use", function_call: "tool_use", length: "max_tokens", content_filter: "refusal" };

function parseArgs(raw: string): unknown {
  if (!raw.trim()) return {};
  try { return JSON.parse(raw); } catch { return { _invalid_json: raw.slice(0, 2000) }; }
}

/** OpenAI completion → internal response (text block + tool_use blocks). */
export function fromOpenAI(c: ChatCompletion): LlmResponse {
  const choice = c.choices[0];
  const msg = choice?.message ?? {};
  const content: ContentBlock[] = [];
  const text = msg.content ?? "";
  if (text) content.push({ type: "text", text, citations: null } as unknown as ContentBlock);
  if (msg.refusal) content.push({ type: "text", text: msg.refusal, citations: null } as unknown as ContentBlock);
  for (const t of msg.tool_calls ?? []) content.push({ type: "tool_use", id: t.id, name: t.function.name, input: parseArgs(t.function.arguments) } as unknown as ContentBlock);
  const stopReason = msg.refusal ? "refusal" : (STOP[choice?.finish_reason ?? ""] ?? (msg.tool_calls?.length ? "tool_use" : "end_turn"));
  const cached = c.usage?.prompt_tokens_details?.cached_tokens ?? 0;
  return {
    id: c.id,
    model: c.model,
    content,
    stopReason,
    stopDetails: msg.refusal ? { category: "refusal", explanation: msg.refusal } : null,
    usage: { inputTokens: c.usage?.prompt_tokens ?? 0, outputTokens: c.usage?.completion_tokens ?? 0, cacheReadTokens: cached },
  };
}

export class OpenAIProvider implements LlmProvider {
  readonly mode = "LIVE" as const;
  readonly model: string;
  private readonly fetchFn: OpenAIFetch;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(private readonly opts: OpenAIProviderOptions) {
    this.model = opts.model;
    this.fetchFn = opts.fetch ?? (globalThis.fetch as unknown as OpenAIFetch);
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  private get base() { return (this.opts.baseUrl ?? "https://api.openai.com/v1").replace(/\/+$/, ""); }

  headers(): Record<string, string> {
    return {
      "content-type": "application/json",
      authorization: `Bearer ${this.opts.apiKey}`,
      ...(this.opts.organization ? { "OpenAI-Organization": this.opts.organization } : {}),
      ...(this.opts.project ? { "OpenAI-Project": this.opts.project } : {}),
    };
  }

  buildBody(req: ModelRequest, stream: boolean) {
    return {
      model: this.model,
      messages: toOpenAIMessages(req.system, req.messages),
      ...(req.tools.length ? { tools: toOpenAITools(req.tools), tool_choice: "auto" as const } : {}),
      max_completion_tokens: req.maxTokens,
      ...(this.opts.reasoning ? { reasoning_effort: EFFORT[req.effort] } : {}),
      ...(stream ? { stream: true, stream_options: { include_usage: true } } : {}),
    };
  }

  /** POST with retries on 429/5xx/network errors (Retry-After honoured, capped). */
  async post(path: string, body: unknown): Promise<FetchResponseLike> {
    const max = this.opts.maxRetries ?? 3;
    for (let attempt = 0; ; attempt++) {
      let res: FetchResponseLike | null = null;
      let netErr: unknown = null;
      try {
        res = await this.fetchFn(`${this.base}${path}`, {
          method: "POST", headers: this.headers(), body: JSON.stringify(body),
          ...(typeof AbortSignal !== "undefined" && "timeout" in AbortSignal ? { signal: AbortSignal.timeout(this.opts.timeoutMs ?? 300_000) } : {}),
        });
      } catch (e) { netErr = e; }
      if (res?.ok) return res;
      const retryable = netErr != null || (res != null && (res.status === 429 || res.status >= 500));
      if (!retryable || attempt >= max) {
        if (netErr) throw netErr;
        throw new OpenAIError(res!.status, describeError(res!.status, await res!.text().catch(() => "")));
      }
      const after = Number(res?.headers.get("retry-after"));
      await this.sleep(Number.isFinite(after) && after > 0 ? Math.min(after * 1000, 30_000) : Math.min(1000 * 2 ** attempt, 16_000));
    }
  }

  createMessage(req: LlmRequest): Promise<LlmResponse> {
    const { agent: _a, context: _c, ...model } = req;
    return this.send(model);
  }

  async send(req: ModelRequest): Promise<LlmResponse> {
    const res = await this.post("/chat/completions", this.buildBody(req, false));
    return fromOpenAI((await res.json()) as ChatCompletion);
  }

  /** Streaming: text deltas go to `onText`; tool calls are assembled from their fragments. */
  async stream(req: ModelRequest, onText: TextSink): Promise<LlmResponse> {
    const res = await this.post("/chat/completions", this.buildBody(req, true));
    if (!res.body) return fromOpenAI((await res.json()) as ChatCompletion);
    const acc: ChatCompletion = { id: "", model: this.model, choices: [{ message: { content: "", tool_calls: [] }, finish_reason: null }] };
    const msg = acc.choices[0]!.message;
    const calls: ChatToolCall[] = [];
    await readSse(res.body, (chunk: StreamChunk) => {
      if (chunk.id) acc.id = chunk.id;
      if (chunk.model) acc.model = chunk.model;
      if (chunk.usage) acc.usage = chunk.usage;
      for (const ch of chunk.choices ?? []) {
        const d = ch.delta ?? {};
        if (d.content) { msg.content += d.content; onText(d.content); }
        if (d.refusal) msg.refusal = (msg.refusal ?? "") + d.refusal;
        for (const tc of d.tool_calls ?? []) {
          const i = tc.index ?? 0;
          const cur = (calls[i] ??= { id: "", type: "function", function: { name: "", arguments: "" } });
          if (tc.id) cur.id = tc.id;
          if (tc.function?.name) cur.function.name += tc.function.name;
          if (tc.function?.arguments) cur.function.arguments += tc.function.arguments;
        }
        if (ch.finish_reason) acc.choices[0]!.finish_reason = ch.finish_reason;
      }
    });
    msg.tool_calls = calls.filter(Boolean);
    return fromOpenAI(acc);
  }
}

interface StreamChunk {
  id?: string;
  model?: string;
  usage?: ChatCompletion["usage"];
  choices?: Array<{ delta?: { content?: string | null; refusal?: string | null; tool_calls?: Array<{ index?: number; id?: string; function?: { name?: string; arguments?: string } }> }; finish_reason?: string | null }>;
}

/** Reads `data: …` lines of a server-sent event stream until `[DONE]`. */
export async function readSse(body: NonNullable<FetchResponseLike["body"]>, onChunk: (c: StreamChunk) => void): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  const handle = (line: string): boolean => {
    const l = line.trim();
    if (!l.startsWith("data:")) return false;
    const data = l.slice(5).trim();
    if (data === "[DONE]") return true;
    if (data) onChunk(JSON.parse(data) as StreamChunk);
    return false;
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (value) buf += decoder.decode(value, { stream: true });
    let nl: number;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl);
      buf = buf.slice(nl + 1);
      if (handle(line)) return;
    }
    if (done) { if (buf) handle(buf); return; }
  }
}

function describeError(status: number, body: string): string {
  let msg = body.slice(0, 300);
  try { msg = (JSON.parse(body) as { error?: { message?: string } }).error?.message ?? msg; } catch { /* keep raw */ }
  msg = msg.replace(/sk-[A-Za-z0-9_-]{6,}/g, "sk-…");
  if (status === 401) return "La API de OpenAI rechazó la clave (401): revisa OPENAI_API_KEY.";
  if (status === 403) return `La cuenta u organización de OpenAI no tiene acceso (403): ${msg}`;
  if (status === 404) return `Modelo o ruta no encontrados en OpenAI (404): revisa EVOLVIX_LLM_MODEL. ${msg}`;
  if (status === 429) return `OpenAI limitó las peticiones o la cuota está agotada (429): ${msg}`;
  return `OpenAI ${status}: ${msg}`;
}

/** Chat models this key can use, closest to what was typed first (a display name like «GPT-6.2 Sol» is not an id). */
export function rankModelIds(typed: string, ids: string[]): string[] {
  const words = typed.toLowerCase().split(/[^a-z0-9.]+/).filter(Boolean);
  const chat = ids.filter((id) => /^(gpt|o\d|chatgpt)/i.test(id) && !/(audio|realtime|tts|transcribe|image|embedding|search|moderation|dall|whisper|instruct)/i.test(id));
  const score = (id: string) => words.filter((w) => id.toLowerCase().includes(w)).length;
  return [...chat].sort((a, b) => score(b) - score(a) || a.length - b.length || a.localeCompare(b));
}

async function suggestModels(typed: string, url: string, headers: Record<string, string>, fetchFn: OpenAIFetch): Promise<string> {
  try {
    const r = await fetchFn(url, { method: "GET", headers });
    if (!r.ok) return "";
    const ids = ((await r.json()) as { data?: { id?: string }[] }).data?.map((d) => d.id ?? "").filter(Boolean) ?? [];
    const top = rankModelIds(typed, ids).slice(0, 6);
    return top.length ? `Usa el id exacto; tu clave puede usar: ${top.join(", ")}.` : "";
  } catch { return ""; }
}

/**
 * Conexiones: checks the key and that the configured model exists with a free read-only call (GET /models/{id}).
 * Never sends a prompt.
 */
export async function probeOpenAI(env: Record<string, string | undefined>, fetchFn: OpenAIFetch = globalThis.fetch as unknown as OpenAIFetch): Promise<string> {
  const model = env.EVOLVIX_LLM_MODEL?.trim();
  if (!model) throw new Error("Falta EVOLVIX_LLM_MODEL.");
  if (!env.OPENAI_API_KEY) throw new Error("Falta OPENAI_API_KEY.");
  const p = new OpenAIProvider({ model, apiKey: env.OPENAI_API_KEY, baseUrl: env.OPENAI_BASE_URL, organization: env.OPENAI_ORG_ID, project: env.OPENAI_PROJECT_ID, fetch: fetchFn });
  const res = await fetchFn(`${(env.OPENAI_BASE_URL ?? "https://api.openai.com/v1").replace(/\/+$/, "")}/models/${encodeURIComponent(model)}`, { method: "GET", headers: p.headers() });
  if (!res.ok) {
    const err = describeError(res.status, await res.text().catch(() => ""));
    if (res.status !== 404) throw new Error(err);
    const hint = await suggestModels(model, `${(env.OPENAI_BASE_URL ?? "https://api.openai.com/v1").replace(/\/+$/, "")}/models`, p.headers(), fetchFn);
    throw new Error(hint ? `${err} ${hint}` : err);
  }
  const m = (await res.json()) as { id?: string };
  const emb = env.EVOLVIX_EMBEDDING_MODEL?.trim();
  if (emb) {
    const r = await fetchFn(`${(env.OPENAI_BASE_URL ?? "https://api.openai.com/v1").replace(/\/+$/, "")}/models/${encodeURIComponent(emb)}`, { method: "GET", headers: p.headers() });
    if (!r.ok) throw new Error(`Clave válida y modelo de chat disponible, pero el de embeddings falla: ${describeError(r.status, await r.text().catch(() => ""))}`);
    return `Clave válida; el modelo de chat (${m.id ?? model}) y el de embeddings (${emb}) existen.`;
  }
  return `Clave válida; el modelo configurado existe (${m.id ?? model}).`;
}
