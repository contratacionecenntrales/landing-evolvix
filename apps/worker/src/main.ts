/**
 * pnpm worker — BullMQ worker of Evolvix Commerce OS.
 * Registers the scheduled jobs (daily briefing, marketplace sync; policy evolvix-ops) and runs every
 * job enqueued by the Command Center or by the schedules. Requires REDIS_URL and DATABASE_URL.
 */
import { createOpsRuntime, createSwarmRuntime } from "@evolvix/db";
import { OPS_POLICY } from "@evolvix/ops";
import { BullQueue, startSwarmWorker, startWorker } from "@evolvix/ops/bull";

const url = process.env.REDIS_URL;
if (!url) {
  console.error("REDIS_URL no está definido: sin Redis los trabajos se ejecutan en línea desde el Command Center (pnpm ops:sync).");
  process.exit(1);
}

const rt = createOpsRuntime();
const queue = new BullQueue(url);
const schedules = await queue.registerSchedules();
const worker = startWorker(url, rt.ops);
// F6: swarm missions launched from the War Room (their own queue)
const swarm = createSwarmRuntime({ db: rt.db, runner: "worker" });
const swarmWorker = startSwarmWorker(url, (missionId) => swarm.run(missionId));

console.log(`Evolvix worker · ${OPS_POLICY.version} · modo ${process.env.EVOLVIX_MODE === "LIVE" ? "LIVE" : "SANDBOX"}`);
for (const s of schedules) console.log(`  ⏱  ${s.id.padEnd(17)} ${s.pattern}  (${s.tz})`);
console.log("  🐝 swarm-mission     cola «swarm» (misiones del enjambre)");
for (const c of rt.connectors()) console.log(`  ⇄  ${c.channel.padEnd(20)} ${c.mode.padEnd(12)} ${c.detail}`);

async function shutdown(signal: string) {
  console.log(`${signal}: cerrando el worker…`);
  await worker.close();
  await swarmWorker.close();
  await queue.close();
  await rt.db.$disconnect();
  process.exit(0);
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
