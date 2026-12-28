import { MemoryRunStore, SandboxProvider } from "@evolvix/agents";
import { DEFAULT_POLICY } from "@evolvix/gatekeeper";
import { HashingEmbedder, InMemoryJarvisData, InMemoryMemoryStore, JarvisCore, JarvisMemory, policyMemories, SandboxJarvisLlm, type JarvisLlm } from "../src/index.js";

export const AS_OF = new Date("2026-12-06T10:00:00.000Z");

/** Deterministic clock: +1 s per call. */
export function stepClock(start = AS_OF.getTime()) {
  let n = 0;
  return () => new Date(start + 1000 * n++);
}

export async function sandboxJarvis(opts: { llm?: JarvisLlm; seedPolicy?: boolean } = {}) {
  const data = await InMemoryJarvisData.sandbox(AS_OF);
  const store = new MemoryRunStore();
  const memStore = new InMemoryMemoryStore();
  const memory = new JarvisMemory(new HashingEmbedder(), memStore);
  if (opts.seedPolicy !== false) for (const m of policyMemories(DEFAULT_POLICY, AS_OF)) await memory.remember(m);
  const core = new JarvisCore({ llm: opts.llm ?? new SandboxJarvisLlm(), agentLlm: new SandboxProvider(), store, data, memory, clock: stepClock() });
  return { core, data, store, memory, memStore };
}

export const silicone = (data: InMemoryJarvisData) => data.products.find((p) => p.name.startsWith("Collapsible Silicone"))!;
