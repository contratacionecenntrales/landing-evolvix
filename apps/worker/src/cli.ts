/**
 * pnpm ops:sync [--queue] [productId…]  — synchronise marketplaces now (inline, or enqueue with --queue).
 * pnpm ops:briefing [--queue]           — generate the daily briefing now.
 * pnpm ops:study [--queue] [productId…] — cross-market Amazon study (6 marketplaces) now.
 * pnpm ops:swarm "orden" [--queue]      — swarm mission over Postgres (inline, or the worker with --queue).
 * pnpm ops:watch [--queue]             — weekly stress watch of the pipeline now (bulk analysis vs the previous round → alerts).
 * pnpm ops:connections [--probe] [KEY…] — status of every external source (variable names only) and, with --probe, a read-only check of each (or of the named ones, e.g. OPENAI EMBEDDINGS).
 * pnpm ops:calibrate [resultados.csv | --sandbox] — learning loop: record launch results (optional) and calibrate the Gatekeeper policy (proposal only; the CEO decides in /aprendizaje).
 * pnpm ops:sales [--queue]            — F11: read the sales of the followed launches now (drafts with the Amazon Ads TACoS or for the CEO to type; FBA stock cover and reorder point; recalibrates if results changed).
 * pnpm ops:preflight                — F12: can this server run for real (database, migrations, Redis, access, LLM) and the route to the first real niche. Exit 1 if something blocks.
 * pnpm ops:improve                  — F14: audit the system now (continuous improvement): prioritised backlog of what keeps failing or drifting. --json for the code agent.
 * pnpm ops:user --correo=… --nombre=… [--rol=OWNER|OPERATOR|VIEWER] [--cambiar] — creates a user from the server (the password comes
 *   from EVOLVIX_NEW_USER_PASSWORD, never from the command line; deploy/hostalia/usuario.sh asks for it hidden). --cambiar sets a new password.
 * pnpm ops:maintenance [--plan] [--json] — Agentes de mantenimiento: applies the panel's keys and runs a round now (checks after key changes, every 6 h, retries, format checks); --plan only shows it.
 * pnpm ops:reviews [productId…]    — Mejora 3: competitors' 1–3★ reviews (Apify) → dataset → evaluation with M08 (default: up to 3 products without review data).
 * pnpm ops:competitors [projectId…] — Mejora 5: compare the last two Xray exports of each niche → competitor alerts.
 * pnpm ops:demand                  — Mejora 4: SP-API BSR through the niche's Xray curve vs the Helium 10 demand (estimated, read-only).
 * pnpm ops:spend                   — Mejora 8: today's LIVE use of Claude and scrapers against the daily caps (euros only with prices).
 * pnpm ops:heartbeat               — Mejora 9: external check of the worker heartbeat (host cron every 5 min): deduplicated webhook notice when it goes down or recovers; exit 1 if down.
 * pnpm ops:catalog ["kw1, kw2"] [--mp=AMAZON_US,EBAY_US,…] [--json] — escáner de catálogo: barre los marketplaces y analiza cada producto uno a uno.
 * pnpm ops:brain [--json] — El Cerebro: avance hacia el objetivo, cuello de botella, órdenes y lo aprendido (sin ejecutar: lo ejecuta cada ciclo).
 * pnpm ops:expand [--mercado=ES] [--ver] [--json] — llevar productos a otro país: evaluación en su Amazon con el precio y las tarifas medidos del estudio de mercado.
 * pnpm ops:director [--budget=6000] [--ppc=1500|--ppc=none] [--sin-extras] [--json] — Director de Proyecto: plan de la primera inversión.
 * pnpm ops:capacity [--cpus=N --mem=MB] [--managed-db] [--env] — plan de capacidad del servidor (copias de la web, concurrencia, Postgres, Redis).
 * pnpm ops:ads [archivo.csv] [--demo] [--next] [--json] — Cerebro de anuncios: ronda de ganchos × cuerpos × llamadas del producto del Director; con un CSV de Meta/TikTok, lee los resultados.
 * pnpm ops:sellers [--json]           — Analista de vendedores: quién vende, quién es nuevo, en qué invierte, qué le funciona y la competencia por nicho.
 * pnpm ops:winners [--json]           — F17: the day's Top 5 (at most 5 products that pass every gate) and the brand plans by sector.
 * pnpm ops:autopilot [--plan|--pause|--resume|--delegate|--no-delegate] — F15: run one autopilot cycle now (missions, re-evaluations, Jarvis reviews and, F16, the delegated CEO's decisions), only show the plan, or flip the switches.
 * pnpm ops:portfolio [archivo.csv | --pipeline | --round=<id>] [--queue] — bulk analysis in rounds (análisis masivo).
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { parseBulkCandidates, readSandboxLaunchFixtures } from "@evolvix/connectors";
import { createAutopilotRuntime, createConnectionsRuntime, createMaintenanceRuntime, createVaultRuntime, createGoLiveRuntime, createHeartbeatRuntime, createImprovementRuntime, createLearningRuntime, createOpsRuntime, createDemandRuntime, createCompetitorWatchRuntime, createPortfolioRuntime, createReviewMiningRuntime, createSpendRuntime, createSwarmRuntime, createWinnersRuntime, createDirectorRuntime, createBrainRuntime, createCatalogRuntime, createSellerIntelRuntime, createAdBrainRuntime, createExpansionRuntime, parseKeywords, type ReadinessRunOptions, createHeadsRuntime, createAccessRuntime, ROLES, type Role } from "@evolvix/db";
import { parseCaptureFile, type CaptureFile } from "@evolvix/marketplaces";
import { capacityLines, capacityPlan, EXPAND_STATUS_LABEL, improvementDigest, InlineQueue, marketSpace, type MarketKey, READINESS_KEYS, type ConnectionKey, type ReadinessSamples } from "@evolvix/ops";

const [cmd, ...rest] = process.argv.slice(2);
const useQueue = rest.includes("--queue");
const productIds = rest.filter((a) => !a.startsWith("--"));
// Panel de claves: the owner's keys from the app go on top of the environment before any command reads them
await createVaultRuntime().apply().catch((e: unknown) => console.error(`claves del panel: ${e instanceof Error ? e.message : String(e)}`));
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
  } else if (cmd === "portfolio") {
    const pf = createPortfolioRuntime({ db: rt.db, runner: useQueue && process.env.REDIS_URL ? "web" : "cli" });
    const round = rest.find((a) => a.startsWith("--round="))?.slice("--round=".length);
    let started;
    if (round) started = await pf.newRound(round, "cli");
    else if (rest.includes("--pipeline")) started = await pf.fromPipeline("cli");
    else {
      // pnpm runs the script from apps/worker: relative paths are resolved from where the command was typed
      const file = resolve(process.env.INIT_CWD ?? process.cwd(), productIds[0] ?? "packages/connectors/fixtures/bulk/candidatos-sandbox.csv");
      const parsed = parseBulkCandidates(readFileSync(file, "utf8"));
      console.log(`${basename(file)}: ${parsed.candidates.length} candidatos válidos de ${parsed.rows} filas (${parsed.locale}, «${parsed.delimiter}»)`);
      for (const e of parsed.errors) console.log(`    ✗ fila ${e.row}${e.candidateId ? ` (${e.candidateId})` : ""}: ${e.message}`);
      started = await pf.start({ name: basename(file).replace(/\.csv$/i, ""), source: "CSV", fileName: basename(file), trigger: "cli", candidates: parsed.candidates, parseErrors: parsed.errors });
    }
    if (started.mode === "queued") console.log(`Encolado: análisis ${started.runId} (worker)`);
    else {
      const v = await pf.repo.view(started.runId);
      const r = v?.result;
      console.log(`Análisis ${started.runId}: ${v?.status}${v?.error ? ` · ${v.error}` : ""}`);
      if (r) {
        for (const f of r.funnel) console.log(`  ${f.label.padEnd(48)} ${String(f.entered).padStart(5)} → ${f.passed}`);
        console.log(`  Veredictos: PASS ${r.stats.verdicts.PASS} · REVIEW ${r.stats.verdicts.REVIEW} · REJECT ${r.stats.verdicts.REJECT} · finalistas ${r.stats.finalists}`);
        for (const e of r.entries.slice(0, 10)) {
          console.log(`  ${String(e.rank).padStart(3)}. ${(e.portfolioScore * 100).toFixed(1).padStart(5)}  ${e.finalist ? "★" : " "} ${e.base.verdict.padEnd(6)} ${String(e.base.totalScore).padStart(6)}  robustez ${(e.robustness * 100).toFixed(0).padStart(3)} %  colchón −${(e.breakingPoints.maxPriceDrop * 100).toFixed(1)} %  ${e.name}`);
        }
        for (const m of (v.delta?.moved ?? []).filter((x) => x.delta !== 0).slice(0, 10)) console.log(`    ${m.delta > 0 ? "▲" : "▼"} ${Math.abs(m.delta)}  ${m.name} (${m.prevRank} → ${m.rank})`);
      }
    }
  } else if (cmd === "study") {
    const r = await queue.enqueue("market-study", { trigger: "cli", ...(productIds.length ? { productIds } : {}) });
    if (r.mode === "queued") console.log(`Encolado: market-study #${r.jobId}`);
    else {
      const s = r.result;
      console.log(`Estudio de mercado ${s.runId}: ${s.status} · ${s.products} productos × 6 marketplaces de Amazon · ${s.apiCalls} llamadas (${s.modes.join("/") || "—"})`);
      for (const x of s.studies) console.log(`  ${x.asin} · listado en ${x.listed} marketplaces · viable en ${x.viable}${x.best ? ` · mejor ${x.best}` : ""}`);
      for (const e of s.errors) console.log(`    ✗ ${e.marketplace} ${e.step}: ${e.message}`);
    }
  } else if (cmd === "watch") {
    const r = await queue.enqueue("portfolio-watch", { trigger: "cli" });
    if (r.mode === "queued") console.log(`Encolado: portfolio-watch #${r.jobId}`);
    else {
      const s = r.result;
      if (!s.portfolioRunId) console.log(`Vigilancia ${s.runId}: no hay productos evaluados en el pipeline.`);
      else {
        console.log(`Vigilancia ${s.runId}: ${s.products} productos · finalistas ${s.previousFinalists ?? "—"} → ${s.finalists} · análisis ${s.portfolioRunId}${s.previousRunId ? ` (frente a ${s.previousRunId})` : " (primera ronda)"}`);
        console.log(`  Alertas: +${s.alertsCreated} nuevas · ${s.alertsUpdated} actualizadas · ${s.alertsResolved} resueltas · ${s.notified}`);
        for (const a of s.alerts) console.log(`    ${a.severity === "CRITICAL" ? "🔴" : a.severity === "WARNING" ? "🟠" : "🔵"} ${a.title}`);
      }
    }
  } else if (cmd === "sales") {
    const r = await queue.enqueue("launch-sales", { trigger: "cli" });
    if (r.mode === "queued") console.log(`Encolado: launch-sales #${r.jobId}`);
    else {
      const s = r.result;
      console.log(`Ventas ${s.runId}: ${s.status} · ${s.launches} lanzamiento(s) · ${s.ready} listos para confirmar (${s.withAds} con el TACoS de Amazon Ads) · ${s.incomplete} incompletos · ${s.failed} fallidos · ${s.apiCalls} llamadas (${s.modes.join("/") || "—"})`);
      for (const x of s.readings) {
        console.log(`  ${x.status === "READY" ? "✓" : x.status === "INCOMPLETE" ? "◐" : "✗"} ${x.marketplace.padEnd(10)} ${String(x.units ?? "—").padStart(6)} uds · ${x.observedDays} días · margen ${x.netMargin === null ? "—" : `${(x.netMargin * 100).toFixed(1)} %`}${x.suggestedTacos === null ? "" : ` · TACoS Amazon Ads ${(x.suggestedTacos * 100).toFixed(1)} %`}  (${x.productId})`);
        for (const p of x.problems) console.log(`      ${p}`);
        if (x.stock && x.stock.status !== "NO_STOCK_DATA") console.log(`      Stock: ${x.stock.status} · ${x.stock.detail}`);
      }
      if (s.calibration) console.log(`  Calibración ${s.calibration.runId}: ${s.calibration.status}${s.calibration.proposed ? ` → ${s.calibration.proposed.version} (${s.calibration.proposed.changes} cambios, decide en /aprendizaje)` : ""}`);
      console.log(`  Alertas: +${s.alertsCreated} · ${s.alertsResolved} resueltas · ${s.notified}`);
      console.log("  Confirma el TACoS en /aprendizaje (precargado si vino de Amazon Ads): sin tu confirmación no se registra ningún resultado.");
    }
  } else if (cmd === "connections") {
    const conn = createConnectionsRuntime({ db: rt.db });
    const only = rest.filter((a) => !a.startsWith("--")).map((k) => k.toUpperCase());
    const probes = rest.includes("--probe") ? new Map((await conn.probeAll("cli", only)).map((p) => [p.key, p])) : null;
    const o = await conn.overview();
    console.log(`Conexiones · modo ${o.mode} · ${o.ready}/${o.total} listas${o.next ? ` · siguiente paso: ${o.next.def.name}` : ""}`);
    for (const c of o.connections) {
      const icon = c.state === "READY" ? "✓" : c.state === "PARTIAL" ? "◐" : c.state === "MANUAL" ? "✎" : "·";
      const extra = c.state === "MANUAL" ? `${o.helium10.real} informe(s) reales` : c.missing.length ? `falta ${c.missing.join(", ")}` : c.live ? "datos reales" : "lista (modo demostración)";
      console.log(`  ${icon} ${String(c.def.priority).padStart(2)}. ${c.def.name.padEnd(40)} ${extra}`);
      const p = probes?.get(c.key);
      if (p && p.ok !== null) console.log(`       ${p.ok ? "✓" : "✗"} ${p.detail}`);
    }
    for (const v of o.violations) console.log(`  ⚠ ${v.agentKey}: ${v.message}`);
  } else if (cmd === "readiness") {
    const keys = rest.filter((a) => !a.startsWith("--")).map((k) => k.toUpperCase());
    const unknown = keys.filter((k) => !READINESS_KEYS.includes(k as ConnectionKey));
    if (unknown.length) throw new Error(`Sin comprobación de datos: ${unknown.join(", ")}. Fuentes: ${READINESS_KEYS.join(", ")}`);
    const root = process.env.INIT_CWD ?? process.cwd();
    const replayArg = rest.find((a) => a.startsWith("--replay="))?.slice("--replay=".length);
    const record = rest.includes("--record");
    // one instant for the whole check: a replay of its capture runs at the same instant (report windows, "yesterday")
    const capturedAt = new Date();
    let conn = createConnectionsRuntime({ db: rt.db, clock: () => capturedAt });
    let run: ReadinessRunOptions = { capture: record };
    let only = keys as ConnectionKey[];
    if (replayArg) {
      // F12·E2: the readiness check over anonymised captures of a real account (same samples, same instant)
      const dir = resolve(root, replayArg);
      const files = readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => parseCaptureFile(readFileSync(join(dir, f), "utf8"), f));
      if (!files.length) throw new Error(`Sin capturas en ${dir}`);
      const at = new Date(files[0]!.capturedAt);
      conn = createConnectionsRuntime({ db: rt.db, clock: () => at });
      run = { replay: { label: basename(dir), recordings: files.flatMap((f) => f.recordings) }, samples: files[0]!.samples as ReadinessSamples };
      if (!only.length) only = files.map((f) => f.key as ConnectionKey);
    }
    const results = only.length ? await Promise.all(only.map((k) => conn.checkReadiness(k, "cli", undefined, run))) : await conn.checkAllReadiness("cli", run);
    const icon: Record<string, string> = { READY: "✓", MISMATCH: "✗", FAILED: "✗", INCONCLUSIVE: "◐", NOT_CONFIGURED: "·", NOT_APPLICABLE: "·" };
    const o = await conn.readiness();
    console.log(`Comprobación de arranque · ${replayArg ? `captura ${basename(replayArg)}` : `modo ${o.mode}`} · ${o.verified}/${o.total} verificadas en producción`);
    const samplesUsed = record ? await conn.samples() : null;
    const stamp = capturedAt.toISOString().replace(/[:.]/g, "-");
    for (const r of results) {
      console.log(`  ${icon[r.status]} ${r.key.padEnd(12)} ${r.status.padEnd(14)} ${r.summary}${r.sample ? `  [${r.sample}]` : ""}`);
      for (const f of r.findings.filter((x) => x.ok === false)) console.log(`       ✗ ${f.aspect}: esperado ${f.expected}; llegó ${f.observed}${f.fix ? ` → ${f.fix}` : ""}`);
      if (!record || !r.capture) continue;
      if ("error" in r.capture) { console.log(`       ⚠ captura no guardada: ${r.capture.error}`); continue; }
      const dir = join(root, "captures", stamp);
      mkdirSync(dir, { recursive: true });
      const file: CaptureFile = {
        format: "evolvix-capture", version: r.capture.report.version, capturedAt: capturedAt.toISOString(),
        key: r.key, mode: r.mode, samples: samplesUsed, report: r.capture.report, recordings: r.capture.recordings,
      };
      writeFileSync(join(dir, `${r.key}.json`), JSON.stringify(file, null, 1));
      const c = r.capture.report;
      console.log(`       ⤓ captura anonimizada: captures/${stamp}/${r.key}.json (${c.recordings} respuestas · ${c.pseudonymised} ids seudonimizados · ${c.redacted} datos personales o credenciales tapados · ${c.scaledValues} volúmenes escalados)`);
    }
    if (record) console.log("  Las capturas quedan fuera de git (captures/). Revísalas antes de compartirlas: no llevan claves, ids de tu cuenta ni datos de clientes.");
    if (results.some((r) => r.status === "MISMATCH" || r.status === "FAILED")) process.exitCode = 1;
  } else if (cmd === "calibrate") {
    const learning = createLearningRuntime({ db: rt.db });
    if (rest.includes("--sandbox")) {
      const fx = readSandboxLaunchFixtures();
      console.log(`+ ${(await learning.loadSandbox(fx.bulk, fx.launches)).saved} lanzamientos de demostración`);
    } else if (productIds[0]) {
      const file = resolve(process.env.INIT_CWD ?? process.cwd(), productIds[0]);
      const r = await learning.importCsv(readFileSync(file, "utf8"));
      console.log(`+ ${r.saved} resultado(s) de ${basename(file)} · ${r.errors.length} fila(s) con errores`);
      for (const e of r.errors) console.log(`  ✗ fila ${e.row}${e.product ? ` (${e.product})` : ""}: ${e.message}`);
    }
    const { runId, status, result: c } = await learning.calibrate("cli");
    console.log(`Calibración ${runId}: ${status} · ${c.sample.mature}/${c.sample.submitted} lanzamientos maduros (${c.sample.classes.WINNER} ganadores · ${c.sample.classes.MARGINAL} marginales · ${c.sample.classes.LOSER} perdedores) · base ${c.basePolicyVersion}`);
    console.log(`  AUC de la puntuación ${c.scoreAuc ?? "—"} · sesgo del margen ${c.forecast.netMargin.bias ?? "—"}`);
    for (const m of c.metrics.filter((x) => x.signal === "INFORMATIVE" || x.signal === "INVERSE")) console.log(`  ${m.signal === "INFORMATIVE" ? "▲" : "▼"} ${m.id} AUC ${m.auc}`);
    if (c.proposal) {
      console.log(`  Propuesta ${c.proposal.version}:`);
      for (const ch of c.proposal.changes) console.log(`    ${ch.path}: ${ch.from} → ${ch.to} · ${ch.reason}`);
      console.log("  Nada se aplica hasta que el CEO acepte en /aprendizaje.");
    } else console.log(`  ${c.proposalReason}`);
  } else if (cmd === "preflight") {
    const { preflight, steps, done, total } = await createGoLiveRuntime({ db: rt.db }).plan();
    const icon = { OK: "✓", WARN: "!", BLOCK: "✗" } as const;
    console.log(`Servidor · modo ${preflight.mode} · ${preflight.ok ? "listo" : `${preflight.blocking} bloqueo(s)`} · ${preflight.warnings} aviso(s)`);
    for (const c of preflight.checks) console.log(`  ${icon[c.level]} ${c.label.padEnd(28)} ${c.detail}${c.fix ? `\n       → ${c.fix}` : ""}`);
    const sIcon = { DONE: "✓", NEXT: "→", BLOCKED: "✗", PENDING: "·" } as const;
    console.log(`\nRuta hasta el primer nicho real · ${done}/${total}`);
    for (const [i, st] of steps.entries()) console.log(`  ${sIcon[st.state]} ${i + 1}. ${st.title.padEnd(42)} ${st.detail}${st.state !== "DONE" && st.action?.command ? ` (${st.action.command})` : ""}`);
    if (!preflight.ok) process.exitCode = 1;
  } else if (cmd === "improve") {
    const r = await createImprovementRuntime({ db: rt.db }).audit("cli");
    if (rest.includes("--json")) console.log(JSON.stringify(r.findings, null, 2));
    else {
      console.log(`Mejora continua · ${r.found} mejora(s) · ${r.created} nueva(s) · ${r.reopened} reabierta(s) · ${r.resolved} resuelta(s) sola(s)`);
      console.log(improvementDigest(r.findings, 20));
    }
  } else if (cmd === "user") {
    const arg = (k: string) => rest.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3).trim() ?? "";
    const email = arg("correo"), name = arg("nombre") || email.split("@")[0] || "", r = (arg("rol") || "OWNER").toUpperCase() as Role;
    const password = process.env.EVOLVIX_NEW_USER_PASSWORD ?? "";
    if (!email || !ROLES.includes(r) || !password) {
      console.error("Uso: EVOLVIX_NEW_USER_PASSWORD=… pnpm ops:user --correo=<correo> [--nombre=<nombre>] [--rol=OWNER|OPERATOR|VIEWER] [--cambiar]");
      process.exitCode = 2;
    } else {
      try {
        const res = await createAccessRuntime({ db: rt.db }).ensureUser({ email, name, role: r, password }, rest.includes("--cambiar"), "servidor (ops:user)");
        console.log(res.created ? `Usuario ${res.user.email} creado (${r}). Ya puede entrar en /acceso con su correo y su contraseña.`
          : rest.includes("--cambiar") ? `Contraseña y rol de ${res.user.email} actualizados (${r}).`
          : `${res.user.email} ya existía: no se ha tocado (usa --cambiar para poner una contraseña nueva).`);
      } catch (e) {
        console.error(e instanceof Error ? e.message : String(e));
        process.exitCode = 1;
      }
    }
  } else if (cmd === "maintenance") {
    const m = createMaintenanceRuntime({ db: rt.db });
    const json = rest.includes("--json");
    const r = rest.includes("--plan") ? { ...(await m.plan()), results: [] as Array<{ name: string; kind: string; ok: boolean | null; detail: string }> } : await m.tick("cli");
    if (json) console.log(JSON.stringify({ plan: r.plan, results: r.results }, null, 2));
    else {
      const icon = { OK: "✅", CAMBIADA: "🔄", FALLA: "🔴", DIFIERE: "🟠", SIN_COMPROBAR: "⚪", SIN_CONFIGURAR: "·", MANUAL: "✋", SIN_PRUEBA: "·" } as const;
      console.log(`Agentes de mantenimiento · ${r.plan.policyVersion} · ${r.plan.summary.ok} bien · ${r.plan.summary.failing} con problemas · ${r.plan.summary.pending} por comprobar · ${r.plan.summary.unconfigured} sin claves`);
      for (const c of r.plan.connections) console.log(`  ${icon[c.state]} ${c.name.padEnd(48)} ${c.state.padEnd(14)} ${c.detail}`.slice(0, 200));
      for (const c of r.plan.crew) console.log(`  👷 ${c.name.padEnd(30)} ${c.status.padEnd(10)} ${c.detail}`);
      for (const a of r.results) console.log(`  ${a.ok === false ? "✗" : a.ok ? "✓" : "·"} ${a.kind === "PROBE" ? "comprobación" : "formato"} · ${a.name}: ${a.detail}`.slice(0, 220));
      if (!r.results.length && "actions" in r.plan) for (const a of r.plan.actions) console.log(`  → ${a.kind} ${a.name}: ${a.reason}`);
      for (const n of r.plan.notes) console.log(`  ℹ ${n}`);
    }
    if (r.plan.summary.failing) process.exitCode = 1;
  } else if (cmd === "heartbeat") {
    const h = await createHeartbeatRuntime({ db: rt.db }).check();
    const icon = { OK: "✅", LATE: "🟠", DOWN: "🔴", NEVER: "⚪", NOT_EXPECTED: "·" }[h.status];
    console.log(`${icon} Worker ${h.status} · ${h.message}${h.delivered ? ` · aviso ${h.notify === "DOWN" ? "de caída" : "de recuperación"}: ${h.delivered}` : ""}`);
    if (h.status === "DOWN" || h.status === "NEVER") process.exitCode = 1;
  } else if (cmd === "reviews") {
    const rm = createReviewMiningRuntime({ db: rt.db });
    const ids = rest.filter((a) => !a.startsWith("--"));
    const targets = ids.length ? ids : (await rm.candidates(3)).map((c) => c.productId);
    if (!targets.length) console.log("Ningún producto activo sin reseñas de la competencia (o sin ASIN de competidores en su evaluación).");
    for (const id of targets) {
      const m = await rm.mine(id, "cli");
      console.log(`${m.status === "EVALUATED" ? "✅" : "⚠️ "} ${id} · ${m.status} · ${m.detail}`);
      for (const d of m.defects) console.log(`     ${d.theme}: ${Math.round(d.share * 100)} % de las reseñas negativas`);
      if (m.status !== "EVALUATED") process.exitCode = 1;
    }
  } else if (cmd === "competitors") {
    const cw = createCompetitorWatchRuntime({ db: rt.db });
    const runs = productIds.length ? await Promise.all(productIds.map((id) => cw.run(id, "cli"))) : await cw.runAll("cli");
    console.log(`Vigilancia de competidores · ${runs.length} nicho(s) con Xray · ${cw.policy.version}`);
    for (const r of runs) {
      const kinds = Object.entries(r.byKind).map(([k, n]) => `${k.replace("COMPETITOR_", "").toLowerCase()} ${n}`).join(", ");
      console.log(`  ${r.alerts ? "🟠" : "✅"} ${r.niche}: ${r.snapshots} export(s), ${r.products} producto(s) activos, ${r.alertsCreated} alerta(s) nueva(s)${kinds ? ` (${kinds})` : ""}${r.note ? ` · ${r.note}` : ""}`);
    }
  } else if (cmd === "demand") {
    const all = await createDemandRuntime({ db: rt.db }).overview();
    const icon = { CONSISTENT: "✅", DIVERGENT: "🟠", NO_BSR: "·", NO_CURVE: "·", NO_HELIUM10: "·" } as const;
    console.log(`Segunda fuente de demanda · ${all.length} producto(s) · ${all.filter((d) => d.status === "DIVERGENT").length} difieren de Helium 10`);
    for (const d of all) console.log(`  ${icon[d.status]} ${d.name} (${d.marketplace ?? "—"}): ${d.detail}`);
  } else if (cmd === "spend") {
    const sp = await createSpendRuntime({ db: rt.db }).today();
    console.log(`Gasto de hoy · ${sp.date} · ${sp.mode} · ${sp.policyVersion}`);
    console.log(sp.lines.map((l) => `  ${l}`).join("\n"));
  } else if (cmd === "capacity") {
    const { cpus, totalmem } = await import("node:os");
    const arg = (k: string) => rest.find((a) => a.startsWith(`--${k}=`))?.split("=")[1];
    const plan = capacityPlan({ cpus: Number(arg("cpus") ?? cpus().length), memMb: Number(arg("mem") ?? Math.floor(totalmem() / 1048576)), managedDb: rest.includes("--managed-db") });
    if (rest.includes("--env")) {
      for (const [k, v] of Object.entries(plan.env.compose)) console.log(`compose ${k}=${v}`);
      for (const [k, v] of Object.entries(plan.env.app)) console.log(`app ${k}=${v}`);
    } else if (rest.includes("--json")) console.log(JSON.stringify(plan, null, 2));
    else console.log(capacityLines(plan).join("\n"));
  } else if (cmd === "ads") {
    const ab = createAdBrainRuntime({ db: rt.db });
    let round = (await ab.overview()).selected ?? await ab.start("cli");
    const file = rest.find((a) => !a.startsWith("--"));
    if (file) round = await ab.upload(round.id, readFileSync(resolve(file), "utf8"), basename(file));
    else if (rest.includes("--demo")) round = await ab.loadDemo(round.id);
    if (rest.includes("--next")) round = await ab.next(round.id, "cli");
    if (rest.includes("--json")) console.log(JSON.stringify(round, null, 2));
    else {
      const p = round.plan;
      console.log(`Cerebro de anuncios · «${round.productName}» · ronda ${round.round} · ${round.status} · ${p.policyVersion}`);
      console.log(`  ${p.formula}`);
      console.log(`  ${p.production.clips} clips → ${p.ads.length} anuncios · coste máximo por compra ${p.maxCpa ?? "—"} ${p.currency}`);
      const a = round.analysis;
      if (a) {
        console.log(`  ${a.verdict}`);
        for (const h of a.topHooks) console.log(`  ★ ${h.id} ${(100 * (h.rate ?? 0)).toFixed(1)} % · ${h.label}`);
        for (const l of a.lessons) console.log(`  · ${l}`);
      } else for (const h of p.hooks.slice(0, 10)) console.log(`  ${h.id} [${h.angle}] ${h.text}`);
    }
  } else if (cmd === "heads") {
    const r = await createHeadsRuntime({ db: rt.db }).round("cli");
    if (rest.includes("--json")) console.log(JSON.stringify(r.round, null, 2));
    else {
      console.log(r.lines.join("\n"));
      const word = { SI: "SÍ  ", NO: "NO  ", DUDA: "DUDA" } as const;
      console.log("\nProductos (voto de la mesa · sí/no/duda de los 7 responsables):");
      for (const p of r.round.products.slice(0, 30)) {
        console.log(`  ${word[p.table]} ${p.name} · ${p.yes}/${p.no}/${p.doubt} · ${p.tableReason}`);
        for (const h of p.heads.filter((x) => x.vote !== "SI")) console.log(`         ${h.area}: ${word[h.vote].trim()} — ${h.reason}`);
      }
      console.log("\nPor responsable (sí / no / duda):");
      for (const h of r.round.byHead) console.log(`  ${h.area.padEnd(24)} ${h.yes} / ${h.no} / ${h.doubt}`);
    }
  } else if (cmd === "sellers") {
    const r = await createSellerIntelRuntime({ db: rt.db }).run("cli");
    if (rest.includes("--json")) console.log(JSON.stringify(r.report, null, 2));
    else {
      console.log(r.lines.join("\n"));
      console.log("\nVendedores (facturación al mes):");
      for (const s of r.report.sellers) console.log(`  ${s.outcome.padEnd(11)} ${s.name}: ${s.summary}`);
      if (r.report.outsiders.length) {
        console.log("\nInvierten fuera de la primera página de Amazon:");
        for (const o of r.report.outsiders.slice(0, 10)) console.log(`  · ${o.name}: ${o.detail}`);
      }
      for (const n of r.report.dataNotes) console.log(`  ! ${n}`);
    }
  } else if (cmd === "winners") {
    const w = await createWinnersRuntime({ db: rt.db }).run("cli");
    if (rest.includes("--json")) console.log(JSON.stringify({ report: w.report, brands: w.brands }, null, 2));
    else {
      console.log(w.lines.join("\n"));
      if (w.report.excluded.length) {
        console.log("\nPor qué no entran los demás (primer filtro que falla):");
        for (const x of w.report.excluded) console.log(`  ${String(x.count).padStart(4)}  ${x.gate}`);
      }
    }
  } else if (cmd === "director") {
    const num = (flag: string) => { const a = rest.find((x) => x.startsWith(`--${flag}=`)); return a ? a.slice(flag.length + 3) : undefined; };
    const budget: { productEur?: number; ppcCapEur?: number | null; includeLaunchExtras?: boolean } = {};
    if (num("budget") !== undefined) budget.productEur = Number(num("budget")!.replace(",", "."));
    if (num("ppc") !== undefined) budget.ppcCapEur = num("ppc") === "none" ? null : Number(num("ppc")!.replace(",", "."));
    if (rest.includes("--sin-extras")) budget.includeLaunchExtras = false;
    const dr = createDirectorRuntime({ db: rt.db });
    const market = (num("mercado") ?? "GLOBAL").toUpperCase();
    if (!marketSpace(market)) throw new Error(`Mercado desconocido: ${market} (GLOBAL, US, UK, EU, ES, DE, FR, IT).`);
    const d = await dr.run("cli", budget, undefined, market as MarketKey);
    if (d.target) console.log(`Mercado ${d.market}: se planifica en ${d.target}.`);
    if (rest.includes("--json")) console.log(JSON.stringify(d.plan, null, 2));
    else {
      console.log(d.lines.join("\n"));
      const c = d.plan.chosen;
      if (c) {
        console.log(`\nLote: ${c.lot.units} uds (MOQ ${c.lot.moq}) · coste aterrizado ${c.lot.landedPerUnit} ${c.currency}/ud · gastado ${Math.round(c.lot.spentEur)} € · reserva ${Math.round(c.lot.leftoverEur)} €`);
        console.log(`PPC: CPC ${c.ppc.cpc} ${c.currency} · conversión ${(c.ppc.conversionRate * 100).toFixed(0)} % · lanzamiento ${c.ppc.launchDailyBudget} ${c.currency}/día × ${c.ppc.launchDays} días (${Math.round(c.ppc.launchBudgetEur)} €) · después TACoS ${(c.ppc.steadyTacos * 100).toFixed(0)} %`);
        console.log("\nPlan de acción:");
        for (const a of c.actions) console.log(`  ${a.date}  ${a.owner === "CEO" ? "[CEO]    " : "[Sistema]"} ${a.step}${a.costEur !== null ? ` — ${Math.round(a.costEur)} €` : ""}`);
        console.log(`\n${c.success.definition}`);
        for (const x of c.success.checks) console.log(`  ${x.ok ? "✔" : "✘"} ${x.label}: ${x.value}`);
      }
      for (const s of d.plan.skipped.slice(0, 8)) console.log(`  · ${s.name}: ${s.reason}`);
      // the whole team works for the project: what each node does and what the Director orders for the next cycle
      const team = await dr.team(d.market);
      const orders = await dr.orders();
      console.log(`\nEquipo (${team.working}/${team.members.length} en el proyecto): ${team.summary}`);
      for (const m of team.members) console.log(`  ${m.status.padEnd(9)} ${m.name}${m.verdict ? ` · ${m.verdict}` : ""} — ${m.note}`);
      for (const o of [orders.review?.reason, orders.mission?.reason]) if (o) console.log(`  → ${o}`);
    }
  } else if (cmd === "expand") {
    const em = (rest.find((x) => x.startsWith("--mercado="))?.slice(10) ?? "GLOBAL").toUpperCase();
    if (!marketSpace(em)) throw new Error(`Mercado desconocido: ${em} (GLOBAL, US, UK, EU, ES, DE, FR, IT).`);
    const ex = createExpansionRuntime({ db: rt.db });
    const options = await ex.options(em as MarketKey);
    const done = rest.includes("--ver") ? [] : await ex.expand(em as MarketKey, "cli");
    if (rest.includes("--json")) console.log(JSON.stringify({ options, done }, null, 2));
    else {
      for (const p of options) for (const o of p.options) if (o.status !== "ALREADY") console.log(`  ${EXPAND_STATUS_LABEL[o.status].padEnd(24)} ${p.name} → ${o.marketplace}: ${o.reason}`);
      for (const d of done) console.log(d.evaluationId ? `✔ ${d.name}: evaluado también en ${d.added.join(", ")} → ${d.verdict} ${d.score?.toFixed(1)}/100` : `✘ ${d.name}: ${d.error}`);
      if (!rest.includes("--ver") && !done.length) console.log("Ningún producto listo para otro país con datos medidos.");
    }
  } else if (cmd === "brain") {
    const bm = (rest.find((x) => x.startsWith("--mercado="))?.slice(10) ?? "GLOBAL").toUpperCase();
    if (!marketSpace(bm)) throw new Error(`Mercado desconocido: ${bm} (GLOBAL, US, UK, EU, ES, DE, FR, IT).`);
    const t = await createBrainRuntime({ db: rt.db }).think(undefined, bm as MarketKey);
    if (rest.includes("--json")) console.log(JSON.stringify(t, null, 2));
    else {
      console.log(`El Cerebro · ${t.policyVersion} · avance ${t.progress.toFixed(1)}/100${t.delta !== null ? ` (${t.delta >= 0 ? "+" : ""}${t.delta})` : ""}`);
      console.log(`Objetivo: ${t.objective}\n`);
      for (const k of t.krs) console.log(`  ${(k.progress * 100).toFixed(0).padStart(3)} %  ${k.label.padEnd(42)} ${k.value} (objetivo ${k.target})${t.constraint?.key === k.key ? "  ← cuello de botella" : ""}`);
      console.log("\nPensamiento:");
      for (const x of t.thoughts) console.log(`  ${x.stage.padEnd(11)} ${x.text}`);
      console.log("\nÓrdenes:");
      for (const o of t.orders) console.log(`  ${o.status.padEnd(8)} ${o.priority.toFixed(0).padStart(3)}  ${o.department} → ${o.title}${o.hold ? ` (${o.hold})` : ""}`);
      console.log("\nLo aprendido:");
      for (const l of t.learning) console.log(`  ${(l.rate * 100).toFixed(0).padStart(3)} %  ${l.label} (${l.improved}/${l.tried})`);
    }
  } else if (cmd === "catalog") {
    const words = rest.filter((a) => !a.startsWith("--"));
    const mp = rest.find((a) => a.startsWith("--mp="))?.slice(5).split(",").filter(Boolean);
    const cat = createCatalogRuntime({ db: rt.db, runner: "cli" });
    const { scanId } = await cat.start({ keywords: parseKeywords(words.join(",") || "pet accessories, kitchen gadgets"), ...(mp ? { marketplaces: mp as never } : {}), trigger: "cli" });
    const scan = (await cat.scan(scanId))!;
    const products = await cat.products(scanId);
    if (rest.includes("--json")) console.log(JSON.stringify({ scan, products: products.map((p) => p.product) }, null, 2));
    else {
      const s = scan.summary?.summary;
      console.log(`Escáner de catálogo · ${scan.policyVersion} · ${scan.mode} · ${scan.status} · ${scan.keywords.join(", ")}`);
      for (const c of scan.summary?.coverage ?? []) console.log(`  ${c.status.padEnd(14)} ${c.marketplace.padEnd(14)} ${String(c.listings).padStart(4)} fichas · ${String(c.products).padStart(3)} productos${c.errors[0] ? ` — ${c.errors[0]}` : ""}`);
      if (s) console.log(`\n${s.listings} fichas → ${s.products} productos (${s.multiMarketplace} en varios marketplaces): ${s.candidates} candidatos · ${s.watch} a vigilar · ${s.discarded} descartados\n`);
      for (const { rank, product: p } of products.slice(0, 25)) {
        console.log(`${String(rank).padStart(3)}. ${p.score.toFixed(1).padStart(5)} ${p.verdict.padEnd(9)} ${p.economics.margin === null ? "   —  " : `${(p.economics.margin * 100).toFixed(1).padStart(5)}%`} ${p.marketplaces.length} mp · ${p.title.slice(0, 70)}`);
        console.log(`       → ${p.nextStep}`);
      }
      if (scan.status === "FAILED") process.exitCode = 1;
    }
  } else if (cmd === "autopilot") {
    const ap = createAutopilotRuntime({ db: rt.db, runner: "cli" });
    if (rest.includes("--delegate") || rest.includes("--no-delegate")) {
      const s = await ap.configure({ delegated: rest.includes("--delegate") });
      console.log(s.delegated ? "Decisiones delegadas: el CEO delegado decide cada ciclo (Configuración → CEO delegado)." : "Decisiones de vuelta al CEO: la bandeja espera tu decisión.");
    } else if (rest.includes("--pause") || rest.includes("--resume")) {
      const s = await ap.configure({ paused: rest.includes("--pause") });
      console.log(`Piloto automático ${s.paused ? "en pausa" : "en marcha"}.`);
    } else if (rest.includes("--plan")) {
      const ov = await ap.overview();
      console.log(`Piloto automático · ${ov.setting.paused ? "en pausa" : "en marcha"} · ${ov.policy.version}`);
      if (ov.next.skipped) console.log(`  ${ov.next.skipped}`);
      for (const a of ov.next.actions) console.log(`  → ${a.kind.padEnd(10)} ${a.kind === "MISSION" ? a.query : a.kind === "WINNERS" ? `Top 5 de ${a.date}` : a.name} — ${a.reason}`);
      for (const n of ov.next.notes) console.log(`  · ${n}`);
      console.log(`\nDecisiones ${ov.setting.delegated ? "delegadas" : "del CEO"} · últimas tomadas por el CEO delegado: ${ov.delegatedDecisions.length}`);
      for (const d of ov.delegatedDecisions.slice(0, 10)) console.log(`  ⚖ ${d.title} — ${d.detail}`);
      for (const d of ov.deferred) console.log(`  · ${d}`);
      console.log(`\nBandeja del CEO · ${ov.inbox.length}`);
      for (const i of ov.inbox) console.log(`  • ${i.title} (${i.href})`);
    } else {
      const r = await ap.cycle("cli");
      console.log(`Ciclo del piloto automático: ${r.status}${r.plan.skipped ? ` — ${r.plan.skipped}` : ""}`);
      for (const x of r.results) console.log(`  ${x.status === "SUCCEEDED" ? "✓" : "✗"} ${x.kind.padEnd(10)} ${x.target}: ${x.error ?? x.detail}`);
      for (const n of r.plan.notes) console.log(`  · ${n}`);
      if (r.report) console.log(`\n${r.report.lines.join("\n")}`);
      if (r.status === "FAILED") process.exitCode = 1;
    }
  } else {
    console.error("Uso: cli.ts sync|briefing|study|swarm|portfolio|watch|sales|connections|readiness|calibrate|preflight|improve|heartbeat|maintenance|user|spend|reviews|competitors|demand|sellers|ads|capacity|winners|director|expand|brain|catalog|autopilot [--queue|--probe|--sandbox|--delegate|--no-delegate|--record|--replay=<carpeta>] [productId…|projectId…|archivo.csv]");
    process.exitCode = 1;
  }
} finally {
  await queue.close();
  await rt.db.$disconnect();
}
