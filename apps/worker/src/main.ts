/**
 * pnpm worker — BullMQ worker of Evolvix Commerce OS.
 * Registers the scheduled jobs (daily briefing, marketplace sync; policy evolvix-ops) and runs every
 * job enqueued by the Command Center or by the schedules. Requires REDIS_URL and DATABASE_URL.
 */
import { createAgentRuntime, createAutopilotRuntime, createMaintenanceRuntime, createVaultRuntime, createHeadsRuntime, createHeartbeatRuntime, createImprovementRuntime, createOpsRuntime, createPortfolioRuntime, createSwarmRuntime } from "@evolvix/db";
import { OPS_POLICY } from "@evolvix/ops";
import { BullQueue, lanes, startAgentWorker, startPortfolioWorker, startSwarmWorker, startWorker } from "@evolvix/ops/bull";

const url = process.env.REDIS_URL;
if (!url) {
  console.error("REDIS_URL no está definido: sin Redis los trabajos se ejecutan en línea desde el Command Center (pnpm ops:sync).");
  process.exit(1);
}

// Panel de claves: the owner's keys (encrypted in the database) go on top of this process's environment before anything
// reads them, and again every 30 s (a change in the panel reaches the worker without a restart)
const vault = createVaultRuntime();
await vault.apply().catch((e: unknown) => console.error(`claves del panel: ${e instanceof Error ? e.message : String(e)}`));
const rt = createOpsRuntime();
// Mejora 9: heartbeat every minute; the check runs outside the worker (host cron `pnpm ops:heartbeat`, GET /api/health)
const heartbeat = createHeartbeatRuntime({ db: rt.db });
const bootAt = new Date();
const beat = () => heartbeat.beat(bootAt).catch((e: unknown) => console.error(`latido: ${e instanceof Error ? e.message : String(e)}`));
await beat();
const beatTimer = setInterval(() => void beat(), heartbeat.policy.beatEverySeconds * 1000);
const vaultTimer = setInterval(() => void vault.apply().catch((e: unknown) => console.error(`claves del panel: ${e instanceof Error ? e.message : String(e)}`)), 30_000);
// Agentes de mantenimiento: a round every 5 min (checks each source after its keys change, every 6 h, retries failures, format checks)
const maintenance = createMaintenanceRuntime({ db: rt.db });
async function maintain() {
  const r = await maintenance.tick("schedule").catch((e: unknown) => { console.error(`mantenimiento: ${e instanceof Error ? e.message : String(e)}`); return null; });
  if (r?.results.length) console.log(`  🛠  mantenimiento: ${r.results.map((x) => `${x.name} ${x.ok === false ? "✗" : x.ok ? "✓" : "·"}`).join(" · ")}`);
}
await maintain();
const maintainTimer = setInterval(() => void maintain(), maintenance.policy.tickEveryMinutes * 60_000);
const queue = new BullQueue(url);
const schedules = await queue.registerSchedules();
const worker = startWorker(url, rt.ops);
// F6: swarm missions launched from the War Room (their own queue)
const swarm = createSwarmRuntime({ db: rt.db, runner: "worker" });
const swarmWorker = startSwarmWorker(url, (missionId) => swarm.run(missionId));
// F7: bulk analysis in rounds (its own queue)
const portfolio = createPortfolioRuntime({ db: rt.db, runner: "worker" });
const portfolioWorker = startPortfolioWorker(url, (runId) => portfolio.run(runId));
// F9: agent runs queued by the web launcher and by Jarvis delegations (their own queue) + stale-run sweep
const agents = createAgentRuntime({ db: rt.db, runner: "worker" });
const agentWorker = startAgentWorker(url, (runId) => agents.execute(runId));
async function sweep() {
  const s = await agents.sweepStale().catch((e: unknown) => { console.error(`barrido de ejecuciones: ${e instanceof Error ? e.message : String(e)}`); return null; });
  if (s && s.queued + s.running > 0) console.log(`  🧹 ejecuciones colgadas marcadas como fallidas: ${s.queued} en cola · ${s.running} en curso`);
}
await sweep();
const sweepTimer = setInterval(() => void sweep(), OPS_POLICY.agents.sweepEveryMinutes * 60_000);
// F14: continuous improvement — the auditor reads the system's own tables every few minutes, 24/7 (proposes, never applies)
const improvement = createImprovementRuntime({ db: rt.db });
async function improve() {
  const r = await improvement.audit("schedule").catch((e: unknown) => { console.error(`mejora continua: ${e instanceof Error ? e.message : String(e)}`); return null; });
  if (r && r.created + r.reopened + r.resolved > 0) console.log(`  🔁 mejora continua: ${r.found} pendiente(s) · ${r.created} nueva(s) · ${r.reopened} reabierta(s) · ${r.resolved} resuelta(s)`);
}
await improve();
const improveTimer = setInterval(() => void improve(), improvement.policy.everyMinutes * 60_000);
// Mesa de responsables (2026-12-21): every hour, 24/7 and independent of the autopilot switch, the heads vote SÍ / NO / DUDA on every product
const heads = createHeadsRuntime({ db: rt.db });
async function headsTick() {
  const r = await heads.tick("schedule").catch((e: unknown) => { console.error(`mesa de responsables: ${e instanceof Error ? e.message : String(e)}`); return null; });
  if (r) console.log(`  🗳  ${r.round.headline}`);
}
await headsTick();
// checked every 5 minutes, a round only once an hour has passed (a restart does not repeat it)
const headsTimer = setInterval(() => void headsTick(), 5 * 60_000);
// F15: the company on autopilot — scouts, re-evaluations and Jarvis reviews with the six agents every cycle.
// Proposes, never decides: money and irreversible steps wait in the CEO's inbox. The switch lives in Configuración.
const autopilot = createAutopilotRuntime({ db: rt.db, runner: "worker", swarm });
async function autopilotCycle() {
  const r = await autopilot.cycle("schedule").catch((e: unknown) => { console.error(`piloto automático: ${e instanceof Error ? e.message : String(e)}`); return null; });
  if (!r) return;
  if (r.status === "SKIPPED") { if (r.plan.skipped && !/pausa/.test(r.plan.skipped)) console.log(`  ✈  piloto automático: ${r.plan.skipped}`); return; }
  const n = (k: string) => r.results.filter((x) => x.kind === k && x.status === "SUCCEEDED").length;
  console.log(`  ✈  piloto automático (${r.status}): ${n("MISSION")} misión · ${n("REEVALUATE")} re-evaluación(es) · ${n("REVIEW")} revisión(es) de Jarvis${r.report ? " · informe diario enviado" : ""}`);
}
await autopilotCycle();
const autopilotTimer = setInterval(() => void autopilotCycle(), autopilot.policy.cycleEveryMinutes * 60_000);

console.log(`Evolvix worker · ${OPS_POLICY.version} · modo ${process.env.EVOLVIX_MODE === "LIVE" ? "LIVE" : "SANDBOX"}`);
for (const s of schedules) console.log(`  ⏱  ${s.id.padEnd(17)} ${s.pattern}  (${s.tz})`);
console.log("  🐝 swarm-mission     cola «swarm» (misiones del enjambre)");
console.log("  📊 portfolio-run     cola «portfolio» (análisis masivo por rondas)");
console.log(`  ✈  piloto automático cada ${autopilot.policy.cycleEveryMinutes} min (${autopilot.policy.version}; interruptor en /configuracion)`);
console.log(`  💓 latido           cada ${heartbeat.policy.beatEverySeconds} s (${heartbeat.policy.version}; comprobación externa: pnpm ops:heartbeat, GET /api/health)`);
console.log(`  🗳  responsables     cada ${heads.policy.everyMinutes} min, 24/7 (${heads.policy.version}; sala /responsables)`);
console.log(`  🔑 claves del panel  cada 30 s · 🛠 mantenimiento cada ${maintenance.policy.tickEveryMinutes} min (${maintenance.policy.version}; sala /claves)`);
console.log(`  🔁 mejora continua  cada ${improvement.policy.everyMinutes} min (${improvement.policy.version})`);
console.log(`  🤖 agent-run         cola «agents» (agentes y delegaciones de Jarvis, ${lanes().agents} a la vez; misiones ${lanes().swarm}, análisis ${lanes().portfolio}, operaciones ${lanes().ops})`);
for (const c of rt.connectors()) console.log(`  ⇄  ${c.channel.padEnd(20)} ${c.mode.padEnd(12)} ${c.detail}`);

async function shutdown(signal: string) {
  console.log(`${signal}: cerrando el worker…`);
  await worker.close();
  await swarmWorker.close();
  await portfolioWorker.close();
  clearInterval(sweepTimer);
  clearInterval(improveTimer);
  clearInterval(headsTimer);
  clearInterval(autopilotTimer);
  clearInterval(beatTimer);
  clearInterval(vaultTimer);
  clearInterval(maintainTimer);
  await agentWorker.close();
  await queue.close();
  await rt.db.$disconnect();
  process.exit(0);
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
