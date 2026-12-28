/**
 * pnpm db:seed — load SANDBOX data into the dev database:
 * one research niche with the four Helium 10 fixture uploads, the Gatekeeper evaluations of
 * every SANDBOX candidate, the competitor reviews and supplier quotes of the silicone containers
 * (agent inputs), Evolvix's risk criteria in Jarvis's memory and — Phase 5 — the marketplace ids of the
 * SANDBOX listings plus two recorded marketplace syncs (05-12 baseline, then today) and a briefing,
 * so the Alerts screen starts with real alert history. Skips anything already seeded.
 *
 * F12 · `--essentials` (the default with EVOLVIX_MODE=LIVE; `--demo` forces the demo data) loads only what a real
 * installation needs: the org chart and Evolvix's risk criteria in Jarvis's memory. Demo launches in a real database
 * would be mixed into the calibration, so a LIVE server never gets them by accident.
 */
import { parseHelium10, readSandboxFixture, readSandboxLaunchFixtures, type Helium10Report } from "@evolvix/connectors";
import { SILICONE_QUOTES, SILICONE_REVIEWS } from "@evolvix/agents";
import { DEFAULT_POLICY, evaluateCandidate, NECK_FAN, SANDBOX_CANDIDATES, SILICONE_CONTAINERS } from "@evolvix/gatekeeper";
import { createEmbedder, JarvisMemory, policyMemories } from "@evolvix/jarvis";
import { SANDBOX_LISTINGS } from "@evolvix/marketplaces";
import { createAccessRuntime, createLearningRuntime, createOpsRuntime, createRepos, createSwarmRuntime, getPrisma } from "./index.js";

const NICHE = "Contenedores de silicona plegables (SANDBOX)";
const PETS_NICHE = "Accesorios para mascotas (demo del enjambre)";
const PETS_FILES: Array<[Helium10Report, string]> = [["XRAY", "xray-pet-accessories.csv"], ["CEREBRO", "cerebro-pet-accessories.csv"]];
const FILES: Array<[Helium10Report, string]> = [
  ["XRAY", "xray-silicone-containers.csv"],
  ["CEREBRO", "cerebro-silicone-containers.csv"],
  ["MAGNET", "magnet-silicone-containers.csv"],
  ["BLACK_BOX", "blackbox-kitchen.csv"],
];

async function main() {
  const db = getPrisma();
  const repos = createRepos(db);
  const evaluatedAt = new Date();
  // First owner from the server's environment (Render, AWS…): created once, never overwritten; the password stays a scrypt hash.
  const ownerEmail = process.env.EVOLVIX_OWNER_EMAIL?.trim(), ownerPassword = process.env.EVOLVIX_OWNER_PASSWORD ?? "";
  if (ownerEmail && ownerPassword) {
    try {
      const r = await createAccessRuntime({ db }).ensureUser({ email: ownerEmail, name: process.env.EVOLVIX_OWNER_NAME?.trim() || ownerEmail.split("@")[0]!, role: "OWNER", password: ownerPassword }, false, "servidor (arranque)");
      console.log(r.created ? "+ Propietario creado desde EVOLVIX_OWNER_EMAIL: ya puede entrar con su correo y su contraseña" : "= El propietario de EVOLVIX_OWNER_EMAIL ya existe: no se toca (su contraseña se cambia en /usuarios)");
    } catch (e) {
      console.error(`! No se pudo crear el propietario: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  const essentials = process.argv.includes("--essentials") || (process.env.EVOLVIX_MODE === "LIVE" && !process.argv.includes("--demo"));
  if (essentials) {
    const memory = new JarvisMemory(createEmbedder(process.env), repos.memory);
    let added = 0;
    for (const m of policyMemories(DEFAULT_POLICY, evaluatedAt)) if ((await memory.remember(m)).created) added++;
    console.log(`+ ${added} criterios de riesgo en la memoria de Jarvis (${memory.embedder.model})`);
    console.log(`+ Organigrama: ${await repos.swarm.syncHierarchy()} agentes en 3 niveles`);
    console.log("Instalación real: sin datos de demostración (pnpm db:seed --demo para cargarlos en una base de datos de pruebas).");
    await db.$disconnect();
    return;
  }

  let project = await db.researchProject.findFirst({ where: { name: NICHE } });
  if (project) {
    console.log(`= Nicho ya existe: ${project.id}`);
  } else {
    project = await repos.projects.create({ name: NICHE, marketplace: "AMAZON_US", establishedBrands: ["Kitchtic", "Stuff4Kitchen"] });
    for (const [report, file] of FILES) {
      const imp = await repos.imports.saveParsed(project.id, parseHelium10(readSandboxFixture(file), { fileName: file, expected: report }));
      console.log(`+ ${report.padEnd(9)} ${imp.rowsOk} filas → ${imp.assignedAgent}`);
    }
  }

  for (const candidate of SANDBOX_CANDIDATES) {
    const exists = await db.product.findFirst({ where: { name: candidate.product.name } });
    if (exists) { console.log(`= ${candidate.product.name} ya evaluado`); continue; }
    const result = evaluateCandidate(candidate, { evaluatedAt });
    const projectId = candidate.id === "sbx-silicone-containers" ? project.id : undefined;
    await repos.evaluations.save({ input: candidate, result, projectId, triggeredBy: "seed:sandbox" });
    console.log(`+ ${candidate.product.name}: ${result.totalScore} → ${result.verdict}`);
  }
  const silicone = await db.product.findFirst({ where: { name: SILICONE_CONTAINERS.product.name }, orderBy: { createdAt: "asc" } });
  if (silicone) {
    const r = await repos.datasets.save(silicone.id, "COMPETITOR_REVIEWS", SILICONE_REVIEWS);
    const q = await repos.datasets.save(silicone.id, "SUPPLIER_QUOTES", SILICONE_QUOTES);
    console.log(`${r.created ? "+" : "="} ${SILICONE_REVIEWS.length} reseñas · ${q.created ? "+" : "="} ${SILICONE_QUOTES.length} cotizaciones (${silicone.name})`);
  }

  const memory = new JarvisMemory(createEmbedder(process.env), repos.memory);
  let added = 0;
  for (const m of policyMemories(DEFAULT_POLICY, evaluatedAt)) if ((await memory.remember(m)).created) added++;
  console.log(`+ ${added} criterios de riesgo en la memoria de Jarvis (${memory.embedder.model})`);

  for (const l of SANDBOX_LISTINGS) {
    const name = SANDBOX_CANDIDATES.find((c) => c.id === l.candidateId)!.product.name;
    const product = await db.product.findFirst({ where: { name }, orderBy: { createdAt: "asc" } });
    if (product) await repos.ops.setExternalId(product.id, l.marketplace, l.externalId).catch(() => undefined);
  }
  if (await db.opsRun.count()) {
    console.log("= Sincronizaciones de marketplaces ya registradas");
  } else {
    // Always SANDBOX here: the seed loads demo data, never calls the real marketplaces.
    // The baseline replays the 05-12 recordings; evaluations and alerts are stamped with the real time.
    const market = { at: new Date("2026-12-05T08:00:00Z") };
    const rt = createOpsRuntime({ db, env: {}, marketClock: () => market.at });
    const base = await rt.ops.syncMarketplaces({ trigger: "seed:baseline" });
    market.at = new Date(Math.max(Date.now(), Date.parse("2026-12-06T08:00:00Z")));
    const today = await rt.ops.syncMarketplaces({ trigger: "seed" });
    const brief = await rt.ops.dailyBriefing("seed");
    console.log(`+ Sincronización 05-12: ${base.observations} observaciones · ${base.feeQuotes} tarifas · ${base.reevaluated.length} re-evaluados`);
    console.log(`+ Sincronización hoy: +${today.alertsCreated} alertas · ${today.reevaluated.length} re-evaluados · briefing con ${brief.openAlerts} alertas abiertas`);
  }
  if (await db.marketStudy.count()) {
    console.log("= Estudios de mercado Amazon ya registrados");
  } else {
    // Cross-market Amazon study (6 marketplaces, catalog images) of every product with an ASIN.
    const market = { at: new Date(Math.max(Date.now(), Date.parse("2026-12-06T08:00:00Z"))) };
    const rt = createOpsRuntime({ db, env: {}, marketClock: () => market.at });
    const st = await rt.ops.marketStudy({ trigger: "seed" });
    console.log(`+ Estudio de mercado: ${st.products} productos × 6 marketplaces de Amazon · ${st.studies.reduce((a, x) => a + x.viable, 0)} mercados viables`);
  }

  // F6 · org chart, the pets niche (Helium 10 for the Hunter) and a first swarm mission
  console.log(`+ Organigrama: ${await repos.swarm.syncHierarchy()} agentes en 3 niveles`);
  let pets = await db.researchProject.findFirst({ where: { name: PETS_NICHE } });
  if (pets) {
    console.log(`= Nicho ya existe: ${pets.id}`);
  } else {
    pets = await repos.projects.create({ name: PETS_NICHE, marketplace: "AMAZON_US", establishedBrands: [] });
    for (const [report, file] of PETS_FILES) {
      const imp = await repos.imports.saveParsed(pets.id, parseHelium10(readSandboxFixture(file), { fileName: file, expected: report }));
      console.log(`+ ${report.padEnd(9)} ${imp.rowsOk} filas → ${imp.assignedAgent} (${PETS_NICHE})`);
    }
  }
  if (await db.swarmMission.count()) {
    console.log("= Misiones del enjambre ya registradas");
  } else {
    // Always SANDBOX, no replayed latency: the seed loads demo data
    const swarm = createSwarmRuntime({ db, env: { EVOLVIX_SANDBOX_LATENCY: "off" }, runner: "cli" });
    const { missionId } = await swarm.launch("Investiga el nicho de accesorios para mascotas en USA y Europa", { projectId: pets.id });
    const r = await swarm.run(missionId);
    console.log(`+ Misión del enjambre ${missionId}: ${r.status} · ${r.brief?.headline ?? ""}`);
  }
  // F10·E2: demonstration launches of the SANDBOX batch and a first calibration (the CEO decides in /aprendizaje)
  if (await db.launchOutcome.count()) {
    console.log("= Lanzamientos ya registrados");
  } else {
    const learning = createLearningRuntime({ db });
    const fx = readSandboxLaunchFixtures();
    const l = await learning.loadSandbox(fx.bulk, fx.launches);
    const cal = await learning.calibrate("seed");
    console.log(`+ ${l.saved} lanzamientos de demostración · calibración ${cal.status}${cal.result.proposal ? ` → ${cal.result.proposal.version} (${cal.result.proposal.changes.length} cambios)` : ""}`);
  }
  // F11: two launches the CEO follows (SANDBOX sales of the containers on Amazon US and TikTok US, the neck fan on Amazon US)
  if (await db.launchTracking.count()) {
    console.log("= Lanzamientos en seguimiento ya registrados");
  } else {
    const learning = createLearningRuntime({ db });
    const follow: Array<[string, "AMAZON_US" | "TIKTOK_US", string]> = [
      [SILICONE_CONTAINERS.product.name, "AMAZON_US", "2026-09-01"],
      [SILICONE_CONTAINERS.product.name, "TIKTOK_US", "2026-09-15"],
      [NECK_FAN.product.name, "AMAZON_US", "2026-10-06"],
    ];
    for (const [name, marketplace, date] of follow) {
      const product = await db.product.findFirst({ where: { name }, orderBy: { createdAt: "asc" }, select: { id: true } });
      if (product) await learning.track({ product: product.id, marketplace, launchedAt: new Date(`${date}T00:00:00.000Z`) });
    }
    const r = await createOpsRuntime({ db, env: { EVOLVIX_MODE: "SANDBOX" } }).ops.launchSales("seed");
    console.log(`+ ${r.launches} lanzamientos en seguimiento · ventas leídas: ${r.ready} listas para tu TACoS · ${r.incomplete} incompletas · ${r.failed} fallidas`);
  }
  await db.$disconnect();
}

main().catch((e) => { console.error(e); process.exit(1); });
