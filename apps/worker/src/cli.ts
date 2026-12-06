/**
 * pnpm ops:sync [--queue] [productId…]  — synchronise marketplaces now (inline, or enqueue with --queue).
 * pnpm ops:briefing [--queue]           — generate the daily briefing now.
 * pnpm ops:study [--queue] [productId…] — cross-market Amazon study (6 marketplaces) now.
 * pnpm ops:swarm "orden" [--queue]      — swarm mission over Postgres (inline, or the worker with --queue).
 */
import { createOpsRuntime, createSwarmRuntime } from "@evolvix/db";
import { InlineQueue } from "@evolvix/ops";

const [cmd, ...rest] = process.argv.slice(2);
const useQueue = rest.includes("--queue");
const productIds = rest.filter((a) => !a.startsWith("--"));
const rt = createOpsRuntime();
const queue = useQueue ? await rt.queue() : new InlineQueue(rt.ops);

try {
  if (cmd === "sync") {
    const r = await queue.enqueue("marketplace-sync", { trigger: "cli", ...(productIds.length ? { productIds } : {}) });
    if (r.mode === "queued") console.log(`Encolado: marketplace-sync #${r.jobId}`);
    else {
      const s = r.result;
      console.log(`Sincronización ${s.runId}: ${s.status} · ${s.listings} listings · ${s.apiCalls} llamadas (${s.modes.join("/") || "—"})`);
      console.log(`  Observaciones ${s.observations} · tarifas ${s.feeQuotes} · re-evaluados ${s.reevaluated.length}`);
      for (const e of s.reevaluated) console.log(`    ↻ ${e.productId}: ${e.verdict} ${e.totalScore} (${e.changes} cambios de tarifa)`);
      console.log(`  Alertas: +${s.alertsCreated} nuevas · ${s.alertsUpdated} actualizadas · ${s.alertsResolved} resueltas · ${s.notified}`);
      for (const e of s.errors) console.log(`    ✗ ${e.marketplace} ${e.step}: ${e.message}`);
    }
  } else if (cmd === "briefing") {
    const r = await queue.enqueue("daily-briefing", { trigger: "cli" });
    if (r.mode === "queued") console.log(`Encolado: daily-briefing #${r.jobId}`);
    else console.log(`Briefing ${r.result.briefingId}: ${r.result.openAlerts} alertas de mercado abiertas · ${r.result.notified}`);
  } else if (cmd === "swarm") {
    const query = productIds.join(" ") || "Investiga el nicho de accesorios para mascotas en USA y Europa";
    const swarm = createSwarmRuntime({ db: rt.db, runner: useQueue && process.env.REDIS_URL ? "web" : "cli" });
    const r = await swarm.launch(query);
    if (r.mode === "queued") console.log(`Encolada: misión ${r.missionId} (worker)`);
    else {
      const res = await swarm.run(r.missionId).catch((e: unknown) => { console.error(e instanceof Error ? e.message : e); return null; });
      const view = await swarm.repo.missionView(r.missionId);
      console.log(`Misión ${r.missionId}: ${view?.mission.status} · ${view?.brief?.headline ?? view?.mission.error ?? ""}`);
      for (const p of res?.review?.proposals ?? []) console.log(`  ${p.action.padEnd(9)} ${(p.score * 100).toFixed(0).padStart(3)}  ${p.name}`);
    }
  } else if (cmd === "study") {
    const r = await queue.enqueue("market-study", { trigger: "cli", ...(productIds.length ? { productIds } : {}) });
    if (r.mode === "queued") console.log(`Encolado: market-study #${r.jobId}`);
    else {
      const s = r.result;
      console.log(`Estudio de mercado ${s.runId}: ${s.status} · ${s.products} productos × 6 marketplaces de Amazon · ${s.apiCalls} llamadas (${s.modes.join("/") || "—"})`);
      for (const x of s.studies) console.log(`  ${x.asin} · listado en ${x.listed}/6 · viable en ${x.viable}${x.best ? ` · mejor ${x.best}` : ""}`);
      for (const e of s.errors) console.log(`    ✗ ${e.marketplace} ${e.step}: ${e.message}`);
    }
  } else {
    console.error("Uso: cli.ts sync|briefing|study [--queue] [productId…]");
    process.exitCode = 1;
  }
} finally {
  await queue.close();
  await rt.db.$disconnect();
}
