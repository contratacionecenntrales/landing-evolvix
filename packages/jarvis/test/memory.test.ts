import { DEFAULT_POLICY } from "@evolvix/gatekeeper";
import { describe, expect, it } from "vitest";
import {
  cosine, createEmbedder, EmbedderNotConfiguredError, fnv1a, HASHING_EMBEDDER_MODEL, HashingEmbedder, InMemoryMemoryStore,
  JARVIS_POLICY, JarvisMemory, policyMemories, VoyageEmbedder, OpenAIEmbedder,
} from "../src/index.js";
import { AS_OF } from "./helpers.js";

describe("HashingEmbedder (SANDBOX)", () => {
  const e = new HashingEmbedder();

  it("FNV-1a 32-bit matches the reference vectors", () => {
    expect(fnv1a("")).toBe(0x811c9dc5);
    expect(fnv1a("a")).toBe(0xe40c292c);
    expect(fnv1a("foobar")).toBe(0xbf9cf968);
  });

  it("is deterministic, L2-normalised and sized by policy", () => {
    const a = e.embedOne("Margen neto mínimo del 30 %");
    expect(a).toEqual(e.embedOne("Margen neto mínimo del 30 %"));
    expect(a).toHaveLength(JARVIS_POLICY.memory.dimensions);
    expect(Math.hypot(...a)).toBeCloseTo(1, 10);
  });

  it("accents and case do not matter; related wording scores above unrelated", () => {
    expect(cosine(e.embedOne("MÁRGENES"), e.embedOne("margenes"))).toBeCloseTo(1, 10);
    const q = e.embedOne("¿Qué margen objetivo tenemos?");
    const margin = e.embedOne("Margen neto objetivo de Evolvix: mínimo 30 % sobre ingreso neto.");
    const lead = e.embedOne("Lead time de reposición ideal por debajo de 35 días.");
    expect(cosine(q, margin)).toBeGreaterThan(JARVIS_POLICY.memory.minScore);
    expect(cosine(q, lead)).toBeLessThan(JARVIS_POLICY.memory.minScore);
  });

  it("an empty text embeds to the zero vector (cosine 0, no NaN)", () => {
    expect(cosine(e.embedOne(""), e.embedOne("margen"))).toBe(0);
  });
});

describe("VoyageEmbedder (LIVE adapter)", () => {
  it("sends model, purpose and dimension; reorders by index", async () => {
    const calls: Array<{ url: string; body: Record<string, unknown>; auth: string }> = [];
    const v = new VoyageEmbedder({
      apiKey: "k", model: "embed-test", dimensions: 2,
      fetch: async (url, init) => {
        calls.push({ url, body: JSON.parse(init.body), auth: init.headers.authorization! });
        return { ok: true, status: 200, text: async () => "", json: async () => ({ data: [{ index: 1, embedding: [0, 1] }, { index: 0, embedding: [1, 0] }] }) };
      },
    });
    expect(await v.embed(["a", "b"], "query")).toEqual([[1, 0], [0, 1]]);
    expect(calls[0]!.body).toEqual({ input: ["a", "b"], model: "embed-test", input_type: "query", output_dimension: 2 });
    expect(calls[0]!.auth).toBe("Bearer k");
  });

  it("fails loudly on HTTP errors and malformed responses", async () => {
    const bad = (body: unknown, ok = true) => new VoyageEmbedder({ apiKey: "k", model: "m", dimensions: 2, fetch: async () => ({ ok, status: ok ? 200 : 429, text: async () => "rate limited", json: async () => body }) });
    await expect(bad({}, false).embed(["a"], "document")).rejects.toThrow("Voyage embeddings 429: rate limited");
    await expect(bad({ data: [{ index: 0, embedding: [1, 2, 3] }] }).embed(["a"], "document")).rejects.toThrow("respuesta inesperada");
  });

  it("createEmbedder: hashing unless LIVE + key; LIVE key without model is an explicit error", () => {
    expect(createEmbedder({}).model).toBe(HASHING_EMBEDDER_MODEL);
    expect(createEmbedder({ VOYAGE_API_KEY: "k" }).model).toBe(HASHING_EMBEDDER_MODEL);
    expect(() => createEmbedder({ EVOLVIX_MODE: "LIVE", VOYAGE_API_KEY: "k" })).toThrow(EmbedderNotConfiguredError);
    expect(createEmbedder({ EVOLVIX_MODE: "LIVE", VOYAGE_API_KEY: "k", EVOLVIX_EMBEDDING_MODEL: "embed-x" }).model).toBe("embed-x");
    // OpenAI (default): its key alone keeps the memory lexical; with the embeddings model it is semantic
    expect(createEmbedder({ EVOLVIX_MODE: "LIVE", OPENAI_API_KEY: "sk-k" }).model).toBe(HASHING_EMBEDDER_MODEL);
    const o = createEmbedder({ EVOLVIX_MODE: "LIVE", OPENAI_API_KEY: "sk-k", VOYAGE_API_KEY: "v", EVOLVIX_EMBEDDING_MODEL: "emb-o" });
    expect(o).toBeInstanceOf(OpenAIEmbedder);
    expect(createEmbedder({ EVOLVIX_MODE: "LIVE", OPENAI_API_KEY: "sk-k", VOYAGE_API_KEY: "v", EVOLVIX_EMBEDDING_PROVIDER: "voyage", EVOLVIX_EMBEDDING_MODEL: "e" })).toBeInstanceOf(VoyageEmbedder);
  });

  it("OpenAIEmbedder: asks for the column's dimensions and keeps the order of the texts", async () => {
    const sent: Array<{ url: string; body: Record<string, unknown> }> = [];
    const e = new OpenAIEmbedder({ apiKey: "sk-k", model: "emb-o", dimensions: 2, fetch: async (url, init) => {
      sent.push({ url, body: JSON.parse(init.body) });
      return { ok: true, status: 200, text: async () => "", json: async () => ({ data: [{ index: 1, embedding: [0, 1] }, { index: 0, embedding: [1, 0] }] }) };
    } });
    expect(await e.embed(["a", "b"], "query")).toEqual([[1, 0], [0, 1]]);
    expect(sent[0]).toEqual({ url: "https://api.openai.com/v1/embeddings", body: { input: ["a", "b"], model: "emb-o", dimensions: 2, encoding_format: "float" } });
    const bad = new OpenAIEmbedder({ apiKey: "k", model: "m", dimensions: 3, fetch: async () => ({ ok: true, status: 200, text: async () => "", json: async () => ({ data: [{ index: 0, embedding: [1, 2] }] }) }) });
    await expect(bad.embed(["a"], "document")).rejects.toThrow(/3 dimensiones/);
  });
});

describe("JarvisMemory", () => {
  const memory = () => new JarvisMemory(new HashingEmbedder(), new InMemoryMemoryStore());

  it("rejects an embedder whose dimension differs from the policy (DB column)", () => {
    expect(() => new JarvisMemory({ model: "x", dimensions: 3, embed: async () => [] }, new InMemoryMemoryStore())).toThrow("3 dimensiones");
  });

  it("sourceKey makes remember idempotent (update, not duplicate)", async () => {
    const m = memory();
    const a = await m.remember({ kind: "RISK_CRITERIA", content: "Margen mínimo 30 %", sourceKey: "k1", createdAt: AS_OF });
    const b = await m.remember({ kind: "RISK_CRITERIA", content: "Margen mínimo 35 %", sourceKey: "k1", createdAt: AS_OF });
    expect(a).toEqual({ id: "mem_0001", created: true });
    expect(b).toEqual({ id: "mem_0001", created: false });
    expect((await m.store.recent({ limit: 10 })).map((r) => r.content)).toEqual(["Margen mínimo 35 %"]);
  });

  it("recall: threshold, kinds filter, product scope keeps global entries", async () => {
    const m = memory();
    await m.remember({ kind: "RISK_CRITERIA", content: "Margen neto mínimo del 30 % para cualquier producto.", createdAt: AS_OF });
    await m.remember({ kind: "PRODUCT_NOTE", content: "Margen neto de los contenedores: negociar tapa reforzada.", productId: "p1", createdAt: AS_OF });
    await m.remember({ kind: "PRODUCT_NOTE", content: "Margen neto de la silla: flete caro.", productId: "p2", createdAt: AS_OF });
    await m.remember({ kind: "SUPPLIER_NOTE", content: "Ningbo entrega tarde en Año Nuevo chino.", createdAt: AS_OF });

    const all = await m.recall("margen neto");
    expect(all.map((h) => h.content)).not.toContain("Ningbo entrega tarde en Año Nuevo chino.");
    expect(all.every((h, i) => i === 0 || all[i - 1]!.score >= h.score)).toBe(true);
    const p1 = await m.recall("margen neto", { productId: "p1" });
    expect(p1.map((h) => h.productId).sort()).toEqual([null, "p1"]);
    const notes = await m.recall("margen neto", { kinds: ["PRODUCT_NOTE"] });
    expect(new Set(notes.map((h) => h.kind))).toEqual(new Set(["PRODUCT_NOTE"]));
  });

  it("vectors of another embedding model are never compared", async () => {
    const store = new InMemoryMemoryStore();
    await store.upsert({ kind: "RISK_CRITERIA", content: "x", embedding: new HashingEmbedder().embedOne("margen"), embeddingModel: "other", createdAt: AS_OF });
    expect(await new JarvisMemory(new HashingEmbedder(), store).recall("margen")).toEqual([]);
  });

  it("policy memories quote the versioned thresholds", () => {
    const ms = policyMemories(DEFAULT_POLICY, AS_OF);
    expect(ms.every((m) => m.kind === "RISK_CRITERIA" && m.sourceKey!.startsWith(`policy:${DEFAULT_POLICY.version}:`))).toBe(true);
    const text = ms.map((m) => m.content).join("\n");
    expect(text).toContain("mínimo 30 %");
    expect(text).toContain("ROI mínimo 100 %");
    expect(text).toContain("más de 120 días es knockout");
    expect(text).toContain("PASS con 70 puntos");
  });
});
