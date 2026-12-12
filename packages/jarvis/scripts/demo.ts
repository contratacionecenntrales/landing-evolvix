/**
 * pnpm jarvis:demo ["mensaje"] [--json] — one Jarvis turn over the SANDBOX pipeline (four
 * candidates evaluated by the real Gatekeeper, in-memory traces and vector memory), streamed.
 * pnpm jarvis:briefing — the daily briefing only.
 * EVOLVIX_MODE=LIVE + EVOLVIX_LLM_MODEL + credentials switches Jarvis and its agents to the Claude API.
 */
import { MemoryRunStore, monotonicClock } from "@evolvix/agents";
import { DEFAULT_POLICY } from "@evolvix/gatekeeper";
import {
  buildBriefing, createEmbedder, createJarvisLlms, InMemoryJarvisData, InMemoryMemoryStore, JarvisCore, JarvisMemory, policyMemories,
} from "../src/index.js";

const args = process.argv.slice(2);
const json = args.includes("--json");
const briefingOnly = args.includes("--briefing");
const message = args.find((a) => !a.startsWith("--"))
  ?? "Analiza el nicho de contenedores de silicona para USA y Europa, dime si pasa nuestros 12 filtros y prepárame el escandallo";
const asOf = new Date("2026-12-06T10:00:00.000Z");

const data = await InMemoryJarvisData.sandbox(asOf);
if (briefingOnly) {
  const b = buildBriefing(await data.pipeline(), await data.recentRuns(new Date(0)), asOf);
  console.log(json ? JSON.stringify(b, null, 2) : [
    `Briefing ${b.date} — ${b.headline}`, "",
    "Oportunidades:", ...b.opportunities.map((o) => `  · ${o.title}: ${o.detail}`), "",
    "Alertas:", ...b.alerts.map((a) => `  [${a.severity}] ${a.title}: ${a.detail}`), "",
    "Siguientes pasos:", ...b.nextSteps.map((n) => `  → ${n.owner}: ${n.title}`),
  ].join("\n"));
  process.exit(0);
}

const memory = new JarvisMemory(createEmbedder(process.env), new InMemoryMemoryStore());
for (const m of policyMemories(DEFAULT_POLICY, asOf)) await memory.remember(m);
const { jarvis, agents } = createJarvisLlms(process.env);
const core = new JarvisCore({ llm: jarvis, agentLlm: agents, store: new MemoryRunStore(), data, memory, clock: monotonicClock(() => asOf) });

console.log(`JARVIS · modo ${jarvis.mode} · ${jarvis.model}\nCEO › ${message}\n`);
let lastWasText = false;
for await (const e of core.chat({ message, conversationId: "demo" })) {
  if (json) { console.log(JSON.stringify(e)); continue; }
  if (e.type === "text") { process.stdout.write(e.delta); lastWasText = true; continue; }
  if (lastWasText) { process.stdout.write("\n"); lastWasText = false; }
  if (e.type === "tool.finished") console.log(`  ⚙ ${e.name} → ${e.preview}`);
  if (e.type === "agent.started") console.log(`  ▶ ${e.agent} (${e.runId})${e.parentRunId?.startsWith("run_") && e.parentRunId !== "run_0001" ? ` consulta de ${e.parentRunId}` : ""}`);
  if (e.type === "agent.finished") console.log(`  ■ ${e.agent} ${e.status} ${e.recommendation ?? ""}`);
  if (e.type === "turn.finished") console.log(`\n── ${e.status}${e.error ? ` · ${e.error}` : ""} · propuestas: ${e.proposals.map((p) => p.type).join(", ") || "—"}`);
}
