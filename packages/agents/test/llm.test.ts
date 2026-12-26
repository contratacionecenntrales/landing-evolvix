import type Anthropic from "@anthropic-ai/sdk";
import { SILICONE_CONTAINERS } from "@evolvix/gatekeeper";
import { describe, expect, it } from "vitest";
import {
  AGENT_DEFINITIONS, AnthropicProvider, OpenAIProvider, llmVendor, createLlmProvider, keywordInsightsFromRows, LlmNotConfiguredError, parseQuoteLines,
  parseReviewLines, SandboxProvider, type BetaMessagesClient, type LlmRequest,
} from "../src/index.js";
import { SandboxHelium10Client } from "@evolvix/connectors";
import { AS_OF } from "./helpers.js";

const req: LlmRequest = {
  agent: AGENT_DEFINITIONS.CFO, context: { asOf: AS_OF, candidate: SILICONE_CONTAINERS }, system: "SYS",
  tools: [{ name: "submit_report", description: "d", input_schema: { type: "object" } }],
  messages: [{ role: "user", content: "hola" }], maxTokens: 16000, effort: "high",
};

function fakeClient(reply: Partial<Anthropic.Beta.BetaMessage>) {
  const calls: Anthropic.Beta.MessageCreateParamsNonStreaming[] = [];
  const client: BetaMessagesClient = {
    beta: { messages: { create: async (p) => { calls.push(p); return reply as Anthropic.Beta.BetaMessage; } } },
  };
  return { client, calls };
}

describe("AnthropicProvider", () => {
  const reply = {
    id: "msg_1", model: "served-model", content: [{ type: "text", text: "ok", citations: null }], stop_reason: "end_turn", stop_details: null,
    usage: { input_tokens: 10, output_tokens: 5, cache_creation_input_tokens: 100, cache_read_input_tokens: 900 },
  } as unknown as Partial<Anthropic.Beta.BetaMessage>;

  it("sends adaptive thinking, policy effort, cached system prompt, auto tool choice and the refusal fallback", async () => {
    const { client, calls } = fakeClient(reply);
    const p = new AnthropicProvider({ model: "configured-model", client });
    const res = await p.createMessage(req);
    const sent = calls[0]!;
    expect(sent.model).toBe("configured-model");
    expect(sent.thinking).toEqual({ type: "adaptive" });
    expect(sent.output_config).toEqual({ effort: "high" });
    expect(sent.system).toEqual([{ type: "text", text: "SYS", cache_control: { type: "ephemeral" } }]);
    expect(sent.tool_choice).toEqual({ type: "auto" });
    expect(sent.betas).toEqual(["server-side-fallback-2026-07-01"]);
    expect(sent.fallbacks).toBe("default");
    expect(sent).not.toHaveProperty("context");
    expect(res).toMatchObject({ model: "served-model", stopReason: "end_turn", usage: { inputTokens: 1010, outputTokens: 5, cacheReadTokens: 900 } });
  });

  it("can disable the fallback and maps refusal details", async () => {
    const { client, calls } = fakeClient({ ...reply, stop_reason: "refusal", stop_details: { type: "refusal", category: "bio", explanation: "no" } } as unknown as Partial<Anthropic.Beta.BetaMessage>);
    const res = await new AnthropicProvider({ model: "m", client, fallbacks: false }).createMessage(req);
    expect(calls[0]).not.toHaveProperty("fallbacks");
    expect(res.stopDetails).toEqual({ category: "bio", explanation: "no" });
  });
});

describe("createLlmProvider", () => {
  it("defaults to SANDBOX", () => {
    expect(createLlmProvider({})).toBeInstanceOf(SandboxProvider);
    expect(createLlmProvider({ EVOLVIX_MODE: "SANDBOX", ANTHROPIC_API_KEY: "k" })).toBeInstanceOf(SandboxProvider);
  });
  it("LIVE requires the model id and credentials", () => {
    expect(() => createLlmProvider({ EVOLVIX_MODE: "LIVE", ANTHROPIC_API_KEY: "k" })).toThrow(LlmNotConfiguredError);
    expect(() => createLlmProvider({ EVOLVIX_MODE: "LIVE", EVOLVIX_LLM_MODEL: "m" })).toThrow(/OPENAI_API_KEY/);
    expect(() => createLlmProvider({ EVOLVIX_MODE: "LIVE", EVOLVIX_LLM_MODEL: "m", EVOLVIX_LLM_PROVIDER: "anthropic" })).toThrow(/ANTHROPIC_API_KEY/);
    expect(() => createLlmProvider({ EVOLVIX_MODE: "LIVE", EVOLVIX_LLM_MODEL: "m", EVOLVIX_LLM_PROVIDER: "otro" })).toThrow(/no válido/);
    // only Claude credentials (older servers) → Claude; otherwise OpenAI by default
    const p = createLlmProvider({ EVOLVIX_MODE: "LIVE", EVOLVIX_LLM_MODEL: "m", ANTHROPIC_API_KEY: "k" });
    expect(p).toBeInstanceOf(AnthropicProvider);
    expect(p.mode).toBe("LIVE");
    expect(p.model).toBe("m");
    const o = createLlmProvider({ EVOLVIX_MODE: "LIVE", EVOLVIX_LLM_MODEL: "m", OPENAI_API_KEY: "sk-test", ANTHROPIC_API_KEY: "k" });
    expect(o).toBeInstanceOf(OpenAIProvider);
    expect(llmVendor({})).toBe("openai");
  });
});

describe("context builders", () => {
  it("merges Cerebro and Magnet keyword insights (Cerebro wins, sources tracked)", async () => {
    const h10 = new SandboxHelium10Client();
    const [cerebro, magnet] = await Promise.all([h10.fetchReport("CEREBRO"), h10.fetchReport("MAGNET")]);
    const ks = keywordInsightsFromRows(cerebro.rows, magnet.rows);
    const top = ks[0]!;
    expect(top.keyword).toBe("collapsible food containers");
    expect(top).toMatchObject({ searchVolume: 18200, cpc: 0.92, competingProducts: 2000, cpr: 24, titleDensity: 11, organicRank: 4 });
    expect(top.sources).toContain("CEREBRO");
    expect(ks.some((k) => k.sources.length === 1 && k.sources[0] === "MAGNET")).toBe(true);
    for (let i = 1; i < ks.length; i++) expect(ks[i - 1]!.searchVolume).toBeGreaterThanOrEqual(ks[i]!.searchVolume);
  });

  it("parses pasted reviews and quotes with per-line errors", () => {
    const r = parseReviewLines("1; Leaks\n4,5; Great\nbad line\n6; too many stars");
    expect(r.reviews).toEqual([{ rating: 1, text: "Leaks" }, { rating: 4.5, text: "Great" }]);
    expect(r.errors).toHaveLength(2);
    const q = parseQuoteLines("Ningbo; 3,10; fob; 1000; 20\nPack; 4.95; DDP; 1500; 18; 32\nPack2; 4.95; DDP; 1500; 18");
    expect(q.quotes).toEqual([
      { supplier: "Ningbo", unitCost: 3.1, incoterm: "FOB", moq: 1000, manufacturingDays: 20 },
      { supplier: "Pack", unitCost: 4.95, incoterm: "DDP", moq: 1500, manufacturingDays: 18, ddpTransitDays: 32 },
    ]);
    expect(q.errors).toEqual([expect.stringMatching(/línea 3/)]);
  });
});

describe("Conexiones: Claude API check (F10)", () => {
  it("retrieves the configured model through the SDK's Models API (no prompt is sent)", async () => {
    const { probeAnthropic } = await import("../src/index.js");
    const asked: string[] = [];
    const client = { models: { retrieve: async (id: string) => { asked.push(id); return { id, display_name: "Modelo configurado" }; } } };
    expect(await probeAnthropic({ EVOLVIX_LLM_MODEL: " configured-model " }, client)).toMatch(/el modelo configurado existe \(Modelo configurado\)/);
    expect(asked).toEqual(["configured-model"]);
    await expect(probeAnthropic({}, client)).rejects.toThrow(/Falta EVOLVIX_LLM_MODEL/);
  });
});
