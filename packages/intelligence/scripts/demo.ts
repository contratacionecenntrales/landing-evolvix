/**
 * pnpm swarm:demo ["orden"] [--json] [--fast]
 * Runs a swarm mission in the terminal (SANDBOX unless EVOLVIX_MODE=LIVE): parallel scouts with live logs,
 * the Manager's Executive Brief and Jarvis' proposals. Pets niche includes the Helium 10 exports.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseHelium10 } from "@evolvix/connectors";
import { createIntelligenceConnectors, MemorySwarmStore, SwarmEngine, type Helium10Data } from "../src/index.js";

const args = process.argv.slice(2);
const json = args.includes("--json");
const fast = args.includes("--fast");
const query = args.find((a) => !a.startsWith("--") && a.trim()) ?? "Investiga el nicho de accesorios para mascotas en USA y Europa";
const clock = () => new Date(process.env.SWARM_AT ?? "2026-12-06T09:00:00Z");

const h10Dir = fileURLToPath(new URL("../../connectors/fixtures/helium10/", import.meta.url));
const helium10 = async (projectId: string): Promise<Helium10Data | null> => {
  if (projectId !== "sandbox-pets") return null;
  const read = (f: string) => parseHelium10(readFileSync(h10Dir + f, "utf8"), { fileName: f }).rows;
  return { projectName: "Accesorios para mascotas (SANDBOX)", xray: read("xray-pet-accessories.csv"), cerebro: read("cerebro-pet-accessories.csv") };
};

const connectors = createIntelligenceConnectors(process.env, { clock, latency: !fast && !json });
const store = new MemorySwarmStore();
const t0 = performance.now();
const engine = new SwarmEngine({
  store, connectors, now: clock, helium10,
  onEvent: (e) => {
    if (json) return;
    const ms = String(Math.round(performance.now() - t0)).padStart(6);
    const who = (e.agentKey ?? "MISSION").padEnd(18);
    const msg = (e.data.message ?? e.data.reason ?? e.data.error ?? e.data.title ?? e.data.headline ?? "") as string;
    if (e.type === "task.progress") return;
    const extra = e.type === "jarvis.proposal" ? `${e.data.action} ${e.data.name} — ${e.data.reason}` : msg;
    console.log(`${ms} ms  ${who} ${e.type.padEnd(17)} ${extra}`);
  },
});
const result = await engine.launch(query, { projectId: /mascota|pet/i.test(query) ? "sandbox-pets" : null });
if (json) {
  console.log(JSON.stringify({ status: result.status, brief: result.brief, review: result.review }, null, 2));
} else {
  console.log(`\n=== ${result.status} · ${connectors.mode} ===`);
  if (!result.brief) {
    // a failed mission has no brief: say why instead of printing empty sections
    for (const o of result.outcomes) console.log(`  ${o.agentKey.padEnd(18)} ${o.status}${o.detail ? ` — ${o.detail}` : ""}`);
    process.exit(1);
  }
  console.log(result.brief.headline);
  for (const o of result.brief?.opportunities ?? []) {
    const p = result.review?.proposals.find((x) => x.opportunityKey === o.key);
    console.log(`  ${(o.score * 100).toFixed(0).padStart(3)}  ${o.confidence.padEnd(6)} ${(p?.action ?? "").padEnd(9)} ${o.name}`);
    console.log(`       ${JSON.stringify(o.components)}`);
  }
  console.log(`Conflictos: ${result.brief?.conflicts.map((c) => c.type).join(", ")}`);
  console.log(`Ruido: ${result.brief?.noise.dropped} descartados ${JSON.stringify(result.brief?.noise.reasons)}`);
  console.log(result.review?.headline);
}
