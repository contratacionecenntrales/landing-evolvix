/**
 * pnpm agents:demo [AGENT] [--json] — runs the departmental agents on the SANDBOX candidate
 * (collapsible silicone containers) with the in-memory trace store and prints each report.
 * EVOLVIX_MODE=LIVE + EVOLVIX_LLM_MODEL + ANTHROPIC_API_KEY switches to the Claude API.
 */
import { AgentRuntime, createLlmProvider, DEPARTMENT_AGENTS, MemoryRunStore, monotonicClock, sandboxContext, type DepartmentAgent } from "../src/index.js";

const args = process.argv.slice(2);
const json = args.includes("--json");
const only = args.find((a) => !a.startsWith("--"))?.toUpperCase() as DepartmentAgent | undefined;
const agents = only ? [only] : [...DEPARTMENT_AGENTS];
const asOf = "2026-12-06T10:00:00.000Z";
const llm = createLlmProvider(process.env);
const runtime = new AgentRuntime({ llm, store: new MemoryRunStore(), clock: monotonicClock(() => new Date(asOf)) });
const context = await sandboxContext(asOf);

console.log(`Evolvix agents · modo ${llm.mode} · ${llm.model}\n`);
for (const agent of agents) {
  const r = await runtime.run({ agent, objective: "Evalúa el candidato para su lanzamiento.", context });
  if (json) { console.log(JSON.stringify(r, null, 2)); continue; }
  console.log(`━━ ${agent} · ${r.status} · ${r.report?.recommendation ?? "—"} · herramientas: ${r.toolCalls.map((c) => c.name).join(", ")}`);
  if (r.error) console.log(`   error: ${r.error}`);
  if (r.report) {
    console.log(`   ${r.report.summary}`);
    for (const f of r.report.findings) console.log(`   [${f.severity}] ${f.title}`);
  }
  console.log();
}
