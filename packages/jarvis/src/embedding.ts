import { normalizeText } from "@evolvix/agents";
import { JARVIS_POLICY, type JarvisPolicy } from "./policy.js";

/** Text → vector adapter (dependency-injection point for the semantic memory). */
export interface Embedder {
  /** Stored with every vector: vectors from different models are never compared. */
  readonly model: string;
  readonly dimensions: number;
  embed(texts: string[], purpose: "document" | "query"): Promise<number[][]>;
}

export const HASHING_EMBEDDER_MODEL = "evolvix-hash-v1";

/** 32-bit FNV-1a. */
export function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Deterministic SANDBOX embedder: signed feature hashing of words, word stems, word bigrams and
 * character trigrams of the normalised text, L2-normalised. It captures lexical and morphological
 * overlap (margen / márgenes, proveedor / proveedores) — not paraphrase — and needs no network.
 */
export class HashingEmbedder implements Embedder {
  readonly model = HASHING_EMBEDDER_MODEL;
  readonly dimensions: number;
  private readonly stop: Set<string>;

  constructor(private readonly policy: JarvisPolicy = JARVIS_POLICY) {
    this.dimensions = policy.memory.dimensions;
    this.stop = new Set(policy.stopWords);
  }

  features(text: string): Map<string, number> {
    const w = this.policy.memory.hashing;
    const words = normalizeText(text).split(/[^a-z0-9%]+/).filter((t) => t.length > 1 && !this.stop.has(t));
    const f = new Map<string, number>();
    const add = (k: string, v: number) => f.set(k, (f.get(k) ?? 0) + v);
    words.forEach((t, i) => {
      add(`w:${t}`, w.word);
      if (t.length > w.stemLength) add(`s:${t.slice(0, w.stemLength)}`, w.stem);
      const next = words[i + 1];
      if (next) add(`b:${t}_${next}`, w.bigram);
      const padded = `^${t}$`;
      for (let j = 0; j + 3 <= padded.length; j++) add(`c:${padded.slice(j, j + 3)}`, w.trigram);
    });
    return f;
  }

  embedOne(text: string): number[] {
    const v = new Array<number>(this.dimensions).fill(0);
    for (const [k, weight] of this.features(text)) {
      const h = fnv1a(k);
      const sign = fnv1a(`±${k}`) & 1 ? 1 : -1;
      v[h % this.dimensions]! += sign * weight;
    }
    return l2normalize(v);
  }

  async embed(texts: string[]): Promise<number[][]> {
    return texts.map((t) => this.embedOne(t));
  }
}

export function l2normalize(v: number[]): number[] {
  const n = Math.sqrt(v.reduce((a, x) => a + x * x, 0));
  return n === 0 ? v : v.map((x) => x / n);
}

export function cosine(a: number[], b: number[]): number {
  if (a.length !== b.length) throw new Error(`vector size mismatch ${a.length} vs ${b.length}`);
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i]! * b[i]!;
    na += a[i]! * a[i]!;
    nb += b[i]! * b[i]!;
  }
  return na === 0 || nb === 0 ? 0 : dot / Math.sqrt(na * nb);
}

type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{
  ok: boolean; status: number; json(): Promise<unknown>; text(): Promise<string>;
}>;

export interface VoyageEmbedderOptions {
  apiKey: string;
  model: string;
  dimensions: number;
  fetch?: FetchLike;
  endpoint?: string;
}

/**
 * LIVE embedder: Voyage AI embeddings API (the embedding provider recommended alongside Claude).
 * The model id comes from configuration (EVOLVIX_EMBEDDING_MODEL); the output dimension must
 * match the database column (policy.memory.dimensions).
 */
export class VoyageEmbedder implements Embedder {
  readonly model: string;
  readonly dimensions: number;
  private readonly fetchFn: FetchLike;

  constructor(private readonly opts: VoyageEmbedderOptions) {
    this.model = opts.model;
    this.dimensions = opts.dimensions;
    this.fetchFn = opts.fetch ?? (globalThis.fetch as unknown as FetchLike);
  }

  async embed(texts: string[], purpose: "document" | "query"): Promise<number[][]> {
    if (texts.length === 0) return [];
    const res = await this.fetchFn(this.opts.endpoint ?? "https://api.voyageai.com/v1/embeddings", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${this.opts.apiKey}` },
      body: JSON.stringify({ input: texts, model: this.model, input_type: purpose, output_dimension: this.dimensions }),
    });
    if (!res.ok) throw new Error(`Voyage embeddings ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const body = (await res.json()) as { data?: Array<{ embedding: number[]; index: number }> };
    const data = [...(body.data ?? [])].sort((a, b) => a.index - b.index);
    if (data.length !== texts.length || data.some((d) => d.embedding.length !== this.dimensions)) {
      throw new Error(`Voyage embeddings: respuesta inesperada (${data.length} vectores para ${texts.length} textos).`);
    }
    return data.map((d) => d.embedding);
  }
}

export interface OpenAIEmbedderOptions {
  apiKey: string;
  model: string;
  dimensions: number;
  baseUrl?: string;
  organization?: string;
  project?: string;
  fetch?: FetchLike;
}

/**
 * LIVE embedder on the OpenAI embeddings API (same key as the agents). Asks for `dimensions` = the database column
 * (policy.memory.dimensions, 1024): the model must support shortened outputs. The model id comes from configuration.
 */
export class OpenAIEmbedder implements Embedder {
  readonly model: string;
  readonly dimensions: number;
  private readonly fetchFn: FetchLike;

  constructor(private readonly opts: OpenAIEmbedderOptions) {
    this.model = opts.model;
    this.dimensions = opts.dimensions;
    this.fetchFn = opts.fetch ?? (globalThis.fetch as unknown as FetchLike);
  }

  async embed(texts: string[], _purpose: "document" | "query"): Promise<number[][]> {
    if (texts.length === 0) return [];
    const res = await this.fetchFn(`${(this.opts.baseUrl ?? "https://api.openai.com/v1").replace(/\/+$/, "")}/embeddings`, {
      method: "POST",
      headers: {
        "content-type": "application/json", authorization: `Bearer ${this.opts.apiKey}`,
        ...(this.opts.organization ? { "OpenAI-Organization": this.opts.organization } : {}),
        ...(this.opts.project ? { "OpenAI-Project": this.opts.project } : {}),
      },
      body: JSON.stringify({ input: texts, model: this.model, dimensions: this.dimensions, encoding_format: "float" }),
    });
    if (!res.ok) throw new Error(`OpenAI embeddings ${res.status}: ${(await res.text()).slice(0, 300).replace(/sk-[A-Za-z0-9_-]{6,}/g, "sk-…")}`);
    const body = (await res.json()) as { data?: Array<{ embedding: number[]; index: number }> };
    const data = [...(body.data ?? [])].sort((a, b) => a.index - b.index);
    if (data.length !== texts.length || data.some((d) => d.embedding.length !== this.dimensions)) {
      throw new Error(`OpenAI embeddings: respuesta inesperada (${data.length} vectores para ${texts.length} textos; se esperaban ${this.dimensions} dimensiones).`);
    }
    return data.map((d) => d.embedding);
  }
}

export class EmbedderNotConfiguredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EmbedderNotConfiguredError";
  }
}

/**
 * LIVE embeddings with EVOLVIX_MODE=LIVE + EVOLVIX_EMBEDDING_MODEL and a key: OpenAI (OPENAI_API_KEY, the default) or
 * Voyage (VOYAGE_API_KEY; or EVOLVIX_EMBEDDING_PROVIDER=voyage). Otherwise the deterministic hashing embedder.
 */
export function createEmbedder(env: Record<string, string | undefined> = process.env, policy: JarvisPolicy = JARVIS_POLICY): Embedder {
  if (env.EVOLVIX_MODE !== "LIVE") return new HashingEmbedder(policy);
  const want = env.EVOLVIX_EMBEDDING_PROVIDER?.trim().toLowerCase();
  const vendor = want === "voyage" || want === "openai" ? want : env.OPENAI_API_KEY ? "openai" : env.VOYAGE_API_KEY ? "voyage" : null;
  if (!vendor || (vendor === "openai" && !env.OPENAI_API_KEY) || (vendor === "voyage" && !env.VOYAGE_API_KEY)) return new HashingEmbedder(policy);
  const model = env.EVOLVIX_EMBEDDING_MODEL?.trim();
  if (!model) {
    // OpenAI's key also serves the agents: without an embeddings model the memory simply stays lexical
    if (vendor === "openai" && !want) return new HashingEmbedder(policy);
    throw new EmbedderNotConfiguredError(`${vendor === "openai" ? "OPENAI_API_KEY" : "VOYAGE_API_KEY"} requiere EVOLVIX_EMBEDDING_MODEL (id del modelo de embeddings).`);
  }
  if (vendor === "openai") {
    return new OpenAIEmbedder({ apiKey: env.OPENAI_API_KEY!, model, dimensions: policy.memory.dimensions, baseUrl: env.OPENAI_BASE_URL || undefined, organization: env.OPENAI_ORG_ID || undefined, project: env.OPENAI_PROJECT_ID || undefined });
  }
  return new VoyageEmbedder({ apiKey: env.VOYAGE_API_KEY!, model, dimensions: policy.memory.dimensions });
}
