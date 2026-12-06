/**
 * pnpm ops:sync [--queue] [productId…]  — synchronise marketplaces now (inline, or enqueue with --queue).
 * pnpm ops:briefing [--queue]           — generate the daily briefing now.
 * pnpm ops:study [--queue] [productId…] — cross-market Amazon study (6 marketplaces) now.
 */
import { createOpsRuntime } from "@evolvix/db";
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
