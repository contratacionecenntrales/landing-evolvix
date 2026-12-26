/**
 * Smoke test of the manual-upload flow against a running app (pnpm --filter @evolvix/web start).
 * Creates a niche, checks wrong-slot rejection, uploads the four Helium 10 fixtures, evaluates a
 * product, fetches the audit JSON, and sends the evaluation to the Hunter (which consults
 * Compliance) and to the CFO agents, checking their evidence-backed reports. Finally drives
 * Jarvis in the Command Center: a streamed order delegated in parallel, a proposal, the CEO's
 * decision and its recall from memory in a later turn. Then the marketplace sync, alerts, and the
 * product images + cross-market Amazon study (6 marketplaces), linking an ASIN from the UI, the War Room swarm
 * (Sala de Juntas, Radar), the Command Center (mission from the chat, supply and growth briefs, Kanban), Sourcing and the H10 Lab. Usage: BASE_URL=http://localhost:3000 node apps/web/e2e/smoke.cjs
 */
const { chromium } = require("playwright");
const path = require("node:path");
const FIX = path.resolve(__dirname, "../../../packages/connectors/fixtures/helium10") + "/";
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = process.env.E2E_OUT ?? require("node:os").tmpdir() + "/";
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 90) + " @ " + page.url()));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 90) + " @ " + page.url()); });

  await page.goto(BASE + "/");
  // the live command board: exact counts streamed by SSE
  await page.getByTestId("live-status").filter({ hasText: "En directo" }).waitFor({ timeout: 30000 });
  for (const k of ["products", "runs", "alerts", "director"]) if (!(await page.getByTestId(`live-kpi-${k}`).count())) throw new Error(`centro de mando: falta el KPI ${k}`);
  console.log("centro de mando:", (await page.getByTestId("live-kpi-products").innerText()).replace(/\n/g, " ").slice(0, 80));
  await page.screenshot({ path: OUT + "1-panel.png", fullPage: true });

  // Create a fresh niche
  await page.goto(BASE + "/nichos");
  await page.fill('input[name="name"]', "Prueba E2E contenedores");
  await page.fill('textarea[name="brands"]', "Kitchtic, Stuff4Kitchen");
  await Promise.all([page.waitForURL(/\/nichos\/c/), page.click('button[type="submit"]')]);
  const nicheUrl = page.url();
  console.log("niche", nicheUrl);

  // Wrong slot: Cerebro file into Xray slot
  await page.setInputFiles("#file-XRAY", FIX + "cerebro-silicone-containers.csv");
  await page.getByText(/parece un export de Cerebro/).first().waitFor({ timeout: 15000 });
  console.log("wrong-slot rejected: OK");

  for (const [slot, file] of [["XRAY", "xray-silicone-containers.csv"], ["CEREBRO", "cerebro-silicone-containers.csv"], ["MAGNET", "magnet-silicone-containers.csv"], ["BLACK_BOX", "blackbox-kitchen.csv"]]) {
    await page.setInputFiles(`#file-${slot}`, FIX + file);
    await page.getByText(/Entregado a Agente/).first().waitFor({ timeout: 15000 });
    await page.waitForTimeout(500);
    console.log("uploaded", slot);
  }
  await page.reload();
  const covered = await page.getByText("● Cubierto").count();
  console.log("signals covered:", covered);
  await page.screenshot({ path: OUT + "2-nicho.png", fullPage: true });

  // Submit evaluation with an invalid field first → values must survive
  const fill = async (n, v) => page.fill(`[name="${n}"]`, v);
  const values = { name: "Contenedores plegables E2E", lengthCm: "20", widthCm: "15", heightCm: "8", weightKg: "0.55", unitCost: "3.1",
    moq: "1000", unitsPerShipment: "2000", manufacturingDays: "20", freightRate: "120", transitDays: "30", fixedCostPerShipment: "1200",
    prepCostPerUnit: "0.25", sellingPrice: "24.99", dutyRate: "3.4", additionalTariffRate: "25", returnRate: "4", unsellableReturnShare: "50",
    avgMonthsInStorage: "2", inboundFeePerUnit: "0.3", bsr90dAvg: "1800", bsr365dAvg: "2300", ppcConversionRate: "12", tiktokTrendGrowth30d: "18",
    avgEngagementRate: "6.5", monthlySales12m: "9800, 9400, 10100" };
  for (const [k, v] of Object.entries(values)) await fill(k, v);
  await page.check('[name="attr_foodContact"]');
  await page.selectOption('[name="demoability3s"]', "5");
  await page.selectOption('[name="patentRisk"]', "LOW");
  await page.fill('[name="defects"]', "Tapas que gotean; 32; si; 0.15\nOlor a silicona; 12; si; 0.05");
  await page.click('button:has-text("Evaluar con el Gatekeeper")');
  await page.getByText(/12 valores/).waitFor({ timeout: 15000 });
  console.log("validation error shown; name kept:", await page.inputValue('[name="name"]'));

  await fill("monthlySales12m", "9800, 9400, 10100, 10400, 10900, 11200, 10800, 10600, 11000, 11800, 12900, 12400");
  // F13: two more markets — TikTok US inherits the US customs (duty left empty), Amazon DE types its own
  await page.check('[data-testid="extra-market-toggle"][data-market="TIKTOK_US"]');
  await page.check('[data-testid="extra-market-toggle"][data-market="AMAZON_DE"]');
  for (const [k, v] of Object.entries({ sellingPrice: "24.99", returnRate: "6", unsellableReturnShare: "50", avgMonthsInStorage: "2",
    fulfillmentFee: "3.58", affiliateCommissionRate: "18", affiliateOrderShare: "60" })) await fill(`m_TIKTOK_US_${k}`, v);
  for (const [k, v] of Object.entries({ sellingPrice: "26.99", dutyRate: "6.5", returnRate: "6", unsellableReturnShare: "50", avgMonthsInStorage: "2",
    fulfillmentFee: "4.2", storageCostPerUnitMonth: "0.09" })) await fill(`m_AMAZON_DE_${k}`, v);
  await Promise.all([page.waitForURL(/\/evaluaciones\//, { timeout: 20000 }), page.click('button:has-text("Evaluar con el Gatekeeper")')]);
  console.log("evaluation", page.url());
  console.log("verdict text:", await page.locator("main header").first().innerText());
  await page.screenshot({ path: OUT + "3-evaluacion.png", fullPage: true });
  const json = await (await page.request.get(page.url() + "/json")).json();
  console.log("json score", json.result.totalScore, json.result.verdict, json.result.inputHash.slice(0, 12));
  const mkts = json.input.markets.map((m) => m.marketplace);
  const tt = json.input.markets.find((m) => m.marketplace === "TIKTOK_US");
  if ([...mkts].sort().join(",") !== "AMAZON_DE,AMAZON_US,TIKTOK_US" || mkts[0] !== "AMAZON_US" || tt.dutyRate !== 0.034 || tt.additionalTariffRate !== 0.25) throw new Error(`multi-market input: ${mkts} ${JSON.stringify(tt)}`);
  const m11 = json.result.metrics.find((m) => m.id === "M11_CROSS_MARKET");
  console.log("multimercado:", Object.keys(json.result.unitEconomics).join(","), "| M11", m11.score.toFixed(2), m11.status ?? "");

  // Phase 3: send the evaluation to agents (SANDBOX playbooks over the real tools)
  const evalUrl = page.url();
  await page.click("summary:has-text('Datos adicionales')");
  await page.fill('[name="reviews"]', [
    "1; The lids leak every time I put soup in them.",
    "2; Cracked along the fold after a month in the dishwasher.",
    "2; Smells like plastic even after washing.",
    "5; Perfect for meal prep.",
  ].join("\n"));
  await page.fill('[name="quotes"]', "Ningbo HomeWare; 3.10; FOB; 1000; 20\nPackPro DDP; 4.95; DDP; 1500; 18; 32");
  await page.selectOption('[name="agent"]', "HUNTER");
  await Promise.all([page.waitForURL(/\/agentes\/c/, { timeout: 30000 }), page.click('button:has-text("Enviar a Agente Hunter")')]);
  await page.getByRole("heading", { name: "Consultas a otros agentes" }).waitFor();
  console.log("hunter run", page.url(), "|", (await page.locator("main header").first().innerText()).replace(/\s+/g, " "));
  console.log("hunter findings:", await page.locator("li:has(svg[aria-label]) .font-medium").count(), "evidence links:", await page.locator('a[href^="#toolu_"]').count());
  await page.screenshot({ path: OUT + "5-agente-hunter.png", fullPage: true });
  await page.click('a[href^="/agentes/"]:has-text("Agente Compliance")');
  await page.getByRole("heading", { name: "Plan de certificación" }).waitFor();
  console.log("compliance child", page.url());

  await page.goto(evalUrl);
  await page.selectOption('[name="agent"]', "CFO");
  await Promise.all([page.waitForURL(/\/agentes\/c/, { timeout: 30000 }), page.click('button:has-text("Enviar a Agente CFO")')]);
  await page.getByRole("heading", { name: "Flujo de caja del lote" }).waitFor();
  console.log("cfo run", page.url(), "|", (await page.locator("main header").first().innerText()).replace(/\s+/g, " "));
  await page.screenshot({ path: OUT + "6-agente-cfo.png", fullPage: true });

  // Phase 9: agents in the job queue — «Reintentar» queues a new run and the page follows it live
  const cfoUrl = page.url();
  await Promise.all([
    page.waitForURL((u) => u.pathname.startsWith("/agentes/") && u.href !== cfoUrl, { timeout: 30000 }),
    page.getByTestId("run-retry").click(),
  ]);
  const firstStatus = (await page.locator("main header").first().innerText()).match(/En cola|En curso|Completada|Fallida/)?.[0];
  await page.getByRole("heading", { name: "Flujo de caja del lote" }).waitFor({ timeout: 60000 });
  console.log("retry →", new URL(page.url()).pathname, "| first seen:", firstStatus, "| now:", (await page.locator("main header").first().innerText()).match(/Completada|Fallida/)?.[0]);
  await page.screenshot({ path: OUT + "23-reintento.png", fullPage: true });
  await page.goto(BASE + "/agentes");
  console.log("runs listed:", await page.locator('tbody tr').count());
  await page.screenshot({ path: OUT + "7-agentes.png", fullPage: true });

  // Phase 4: Jarvis Command Center
  const evalId = evalUrl.split("/evaluaciones/")[1];
  await page.goto(BASE + "/jarvis?f=" + evalId);
  await page.fill('textarea[name="message"]', "¿Pasa nuestros 12 filtros? Prepárame el escandallo");
  await page.click('button:has-text("Enviar")');
  await page.getByTestId("agent-card").first().waitFor({ timeout: 30000 });
  console.log("streaming: agent cards visible before the answer:", await page.getByTestId("jarvis-answer").count() === 0 ? "yes" : "answer already there");
  await page.waitForURL(/\/jarvis\?c=conv_/, { timeout: 30000 });
  await page.getByTestId("jarvis-answer").first().waitFor({ timeout: 30000 });
  console.log("jarvis answer:", (await page.getByTestId("jarvis-answer").first().innerText()).split("\n")[0]);
  console.log("agents delegated:", await page.getByTestId("agent-card").count(), "| proposal:", (await page.getByTestId("jarvis-proposal").first().innerText()).split("\n")[0]);
  await page.screenshot({ path: OUT + "8-jarvis.png", fullPage: true });
  await page.getByTestId("jarvis-proposal").first().locator('button:has-text("Aprobar")').click();
  await page.getByText(/Decisión registrada: Aprobar|Registrado en el pipeline/).first().waitFor();
  console.log("decision recorded");
  await page.fill('textarea[name="message"]', "¿Qué decidimos sobre este producto?");
  await page.click('button:has-text("Enviar")');
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="jarvis-answer"]').length >= 2, null, { timeout: 30000 });
  const recall = await page.getByTestId("jarvis-answer").nth(1).innerText();
  console.log("recall mentions the decision:", /Decisión del CEO/.test(recall));
  await page.screenshot({ path: OUT + "9-jarvis-memoria.png", fullPage: true });
  await page.click('a:has-text("Traza auditable de este turno")');
  await page.getByText("Respuesta de Jarvis").waitFor();
  console.log("jarvis trace", page.url());

  // Phase 5: marketplace sync (SANDBOX recordings through the real connectors), alerts, briefing
  await page.goto(BASE + "/operaciones");
  await page.click('button:has-text("Sincronizar ahora")');
  const syncMsg = await page.getByText(/Sincronización (correcta|parcial|encolada)/).first();
  await syncMsg.waitFor({ timeout: 30000 });
  console.log("sync:", await syncMsg.innerText());
  await page.reload();
  console.log("connectors:", (await page.getByTestId("connectors").innerText()).replace(/\s+/g, " ").slice(0, 120));
  console.log("listings with SP-API fees:", await page.locator('[data-testid="listings"] td:has-text("SP-API (Amazon)")').count());
  await page.screenshot({ path: OUT + "10-operaciones.png", fullPage: true });
  await page.click('button:has-text("Generar briefing ahora")');
  await page.getByText(/Briefing generado|Briefing encolado/).first().waitFor({ timeout: 30000 });
  console.log("briefing generated");

  await page.goto(BASE + "/alertas");
  const active = page.getByTestId("alert-item");
  console.log("active alerts:", await active.count(), "| badge:", await page.getByTestId("alerts-badge").innerText());
  const retail = page.locator('[data-testid="alert-item"][data-kind="AMAZON_RETAIL_ENTERED"]').first();
  if (await retail.count()) {
    if (await retail.locator('button:has-text("Vista")').count()) {
      await retail.locator('button:has-text("Vista")').click();
      await page.getByText("Marcada como vista.").waitFor();
      console.log("alert acknowledged");
    }
  }
  await page.screenshot({ path: OUT + "11-alertas.png", fullPage: true });
  // Phase 5+: product images and the cross-market Amazon study (US, UK, DE, FR, IT, ES)
  await page.goto(BASE + "/productos");
  console.log("products with catalog image:", await page.getByTestId("product-image").count(), "of", await page.getByTestId("product-card").count());
  await page.screenshot({ path: OUT + "12-productos.png", fullPage: true });
  await page.locator('[data-testid="product-card"] a.font-medium', { hasText: "Silicone Food Storage" }).first().click();
  await page.getByTestId("study-table").waitFor();
  const classes = await page.getByTestId("study-row").evaluateAll((rows) => rows.map((r) => r.getAttribute("data-class")));
  console.log("study rows:", classes.length, classes.join(","), "| summary:", (await page.getByTestId("study-summary").innerText()).replace(/\s+/g, " "));
  await page.screenshot({ path: OUT + "13-producto-estudio.png", fullPage: true });
  // The E2E product has no ASIN: link one from its evaluation and study it on the spot
  await page.goto(evalUrl);
  await page.click('a:has-text("estudio de mercado en Amazon")');
  await page.waitForURL(/\/productos\//);
  await page.fill('input[name="asin"]', "b0c7k2m4qx");
  await page.click('button:has-text("Vincular y estudiar")');
  await page.getByText(/ASIN B0C7K2M4QX vinculado/).waitFor({ timeout: 30000 });
  await page.reload();
  console.log("linked product: gallery images", await page.getByTestId("gallery").locator("button").count(), "| study rows", await page.getByTestId("study-row").count());
  await page.goto(evalUrl);
  console.log("evaluation shows product image:", await page.getByTestId("evaluation-image").count() === 1);

  await page.goto(BASE + "/jarvis");
  await page.fill('textarea[name="message"]', "Dame el briefing de hoy");
  await page.click('button:has-text("Enviar")');
  await page.getByTestId("jarvis-answer").first().waitFor({ timeout: 30000 });
  console.log("jarvis briefing has market alerts:", (await page.getByTestId("jarvis-answer").first().innerText()).includes("Alertas de mercado"));

  // Phase 6: War Room — launch a swarm mission, watch it live (SSE), then Radar → 12-point form prefill
  await page.goto(BASE + "/sala-de-juntas");
  await page.fill('textarea[name="query"]', "Analiza utensilios de cocina en Estados Unidos, Reino Unido y Alemania");
  await page.click('button:has-text("Desplegar el enjambre")');
  await page.waitForURL(/mission=/);
  await page.waitForFunction(() => document.querySelectorAll('[data-agent][data-status="RUNNING"]').length >= 2, null, { timeout: 15000 });
  console.log("scouts running at once:", await page.locator('[data-agent][data-status="RUNNING"]').count());
  await page.screenshot({ path: OUT + "14-sala-de-juntas-en-vivo.png", fullPage: true });
  await page.getByText("Entrega a JARVIS").waitFor({ timeout: 40000 });
  const statuses = await page.locator("[data-agent]").evaluateAll((els) => els.map((e) => `${e.getAttribute("data-agent")}:${e.getAttribute("data-status")}`));
  console.log("swarm finished:", statuses.join(" "));
  await page.screenshot({ path: OUT + "15-sala-de-juntas.png", fullPage: true });
  const mission = new URL(page.url()).searchParams.get("mission");
  await page.goto(BASE + "/radar?mission=" + mission);
  console.log("radar: tiktok", await page.getByTestId("tiktok-card").count(), "| ads", await page.getByTestId("ad-card").count(), "| opportunities", await page.getByTestId("opportunity-row").count());
  await page.screenshot({ path: OUT + "16-radar.png", fullPage: true });
  await page.getByTestId("opportunity-row").first().locator('button:has-text("Enviar a validación")').click();
  await page.waitForURL(/prefill=/);
  console.log("12-point form prefilled:", await page.inputValue('input[name="name"]'), "| unit cost", await page.inputValue('input[name="unitCost"]'));

  // Phase 6 · Stage 2: Command Center — Managers, live swarm, Kanban; Jarvis launches a mission and gets the supply brief
  await page.goto(BASE + "/jarvis");
  console.log("command center: managers", await page.locator('[data-testid^="manager-"]').count(), "| kanban columns", await page.locator("[data-column]").count(),
    "| opportunities", await page.getByTestId("kanban-opportunity").count(), "| products", await page.getByTestId("kanban-product").count());
  await page.fill('textarea[name="message"]', "Investiga el nicho de accesorios para mascotas en USA y Europa");
  await page.click('button:has-text("Enviar")');
  await page.getByTestId("chat-mission").waitFor({ timeout: 20000 });
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="chat-mission"] [data-status="RUNNING"]').length >= 2, null, { timeout: 15000 });
  console.log("mission from the chat: agents running at once", await page.locator('[data-testid="chat-mission"] [data-status="RUNNING"]').count());
  await page.screenshot({ path: OUT + "17-command-center-mision.png", fullPage: true });
  await page.waitForSelector('[data-testid="chat-mission"] [data-testid="swarm-live"][data-status="SUCCEEDED"]', { timeout: 40000 });
  await page.fill('textarea[name="message"]', "Analiza los contenedores de silicona: sourcing, compliance y escandallo");
  await page.click('button:has-text("Enviar")');
  await page.getByTestId("supply-brief").first().waitFor({ timeout: 30000 });
  console.log("supply brief:", (await page.getByTestId("supply-brief").first().innerText()).replace(/\s+/g, " ").slice(0, 160));
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="jarvis-answer"]').length >= 2, null, { timeout: 30000 });
  await page.goto(BASE + "/jarvis");
  const card = page.locator('[data-column="APPROVE"] [data-testid="kanban-opportunity"][data-decided=""]').first();
  const cardName = await card.locator(".text-sm").first().innerText();
  await card.locator('button:has-text("Aprobar")').click();
  await page.locator('[data-testid="kanban-opportunity"][data-decided="APPROVE"]', { hasText: cardName }).first().waitFor({ timeout: 15000 });
  console.log("kanban: approved", cardName);
  await page.screenshot({ path: OUT + "18-command-center.png", fullPage: true });

  // Phase 6 · Stage 3: Head of Growth & Launch from the chat, Sourcing & Factory Intelligence, Helium 10 Lab & Market Matrix
  await page.fill('textarea[name="message"]', "Prepara el lanzamiento de los contenedores de silicona: listing y campañas PPC");
  await page.click('button:has-text("Enviar")');
  await page.getByTestId("growth-brief").first().waitFor({ timeout: 30000 });
  console.log("growth brief:", (await page.getByTestId("growth-brief").first().innerText()).replace(/\s+/g, " ").slice(0, 160));
  await page.goto(BASE + "/jarvis");
  console.log("growth manager:", (await page.getByTestId("manager-growth").innerText()).replace(/\s+/g, " ").slice(0, 160));
  await page.goto(BASE + "/sourcing");
  console.log("sourcing: quotes side by side", await page.getByTestId("quote-column").count(), "| requirements", await page.getByTestId("requirement").count(),
    "| FDA/CE families", (await page.getByTestId("compliance-family").allInnerTexts()).join(" · "), "| factories", await page.getByTestId("factory-card").count());
  await page.screenshot({ path: OUT + "19-sourcing.png", fullPage: true });
  await page.goto(BASE + "/laboratorio");
  console.log("lab: active H10 reports", await page.locator('[data-testid="h10-slot"][data-active="1"]').count(), "| keywords", await page.getByTestId("h10-keyword").count(),
    "| matrix", (await page.getByTestId("matrix-row").evaluateAll((rs) => rs.map((r) => `${r.dataset.marketplace}:${r.dataset.status}`))).join(" "));
  // Mejora 4: second demand source (SP-API BSR through the niche's Xray curve) for the default product
  const demandStatus = await page.getAttribute('[data-testid="demand-check"]', "data-status");
  if (!demandStatus) throw new Error("demand: no card in the lab");
  console.log("demand:", demandStatus, "|", await page.getByTestId("demand-detail").innerText());
  await page.screenshot({ path: OUT + "20-laboratorio.png", fullPage: true });

  // Phase 7: bulk analysis by rounds (SANDBOX batch → funnel → stress → ranking → new round → promote a finalist)
  await page.goto(BASE + "/analisis-masivo");
  await Promise.all([page.waitForURL(/run=/, { timeout: 60000 }), page.click('[data-testid="batch-sandbox"]')]);
  await page.locator('[data-testid="ranking-row"]').first().waitFor({ timeout: 60000 });
  console.log("bulk: ranked", await page.getByTestId("ranking-row").count(), "| finalists", await page.locator('[data-testid="ranking-row"][data-finalist="true"]').count(),
    "| funnel", (await page.getByTestId("funnel-round").evaluateAll((els) => els.map((e) => `${e.dataset.round}:${e.dataset.passed}`))).join(" "),
    "| parse errors", await page.getByTestId("parse-error").count(), "| scenarios", await page.getByTestId("scenario-break").count());
  await page.screenshot({ path: OUT + "21-analisis-masivo.png", fullPage: true });
  await page.click('[data-testid="batch-new-round"]');
  await page.getByTestId("batch-delta").waitFor({ timeout: 60000 });
  console.log("bulk round 2:", (await page.getByTestId("batch-delta").innerText()).replace(/\s+/g, " ").slice(0, 120));
  await Promise.all([page.waitForURL(/evaluaciones\//, { timeout: 60000 }), page.getByTestId("promote").first().click()]);
  console.log("promoted finalist →", new URL(page.url()).pathname);

  // Phase 8: weekly stress watch of the pipeline (run now from the bulk-analysis room)
  await page.goto(BASE + "/analisis-masivo");
  await page.locator('[data-testid="watch-now"] button').click();
  await page.locator('[data-testid="watch-now"] [role="status"]').waitFor({ timeout: 60000 });
  console.log("watch:", await page.locator('[data-testid="watch-now"] [role="status"]').innerText());
  await page.reload();
  console.log("watch panel:", (await page.getByTestId("watch-last").innerText()).replace(/\s+/g, " ").slice(0, 140), "| alerts", await page.getByTestId("watch-alert").count());
  await page.getByTestId("watch-card").screenshot({ path: OUT + "22-vigilancia.png" });

  // Phase 10: Conexiones (status by variable names, read-only checks, data-contract guarantees)
  await page.goto(BASE + "/conexiones");
  console.log("connections:", await page.getByTestId("connection").count(), "| ready", await page.getByTestId("readiness").innerText().then((t) => t.replace(/\s+/g, " ")),
    "| next:", (await page.getByTestId("next-step").innerText()).slice(0, 60));
  await page.locator('[data-testid="probe-all"] button').click();
  await page.locator('[data-testid="probe-all"] [role="status"]').waitFor({ timeout: 30000 });
  console.log("probe all:", await page.locator('[data-testid="probe-all"] [role="status"]').innerText());
  await page.screenshot({ path: OUT + "24-conexiones.png", fullPage: true });

  // Phase 12 · stage 1: go-live check (real read-only sample per source vs the shape the system expects)
  await page.locator('[data-testid="readiness-all"] button').click();
  await page.locator('[data-testid="readiness-all"] [role="status"], [data-testid="readiness-all"] [role="alert"]').waitFor({ timeout: 60000 });
  console.log("readiness all:", await page.locator('[data-testid="readiness-all"]').innerText().then((t) => t.replace(/\s+/g, " ")));
  await page.reload();
  const rdStatuses = await page.getByTestId("readiness-result").evaluateAll((els) => els.map((e) => e.getAttribute("data-status")));
  console.log("readiness results:", rdStatuses.join(","), "| production", (await page.getByTestId("production-verified").innerText()).replace(/\s+/g, " "));
  if (rdStatuses.filter((x) => x === "READY").length < 8) errors.push("readiness: expected ≥ 8 sources READY on the SANDBOX recordings");
  if (rdStatuses.some((x) => x === "MISMATCH" || x === "FAILED")) errors.push("readiness: a SANDBOX source differs from the expected shape");
  if (!(await page.getByTestId("production-verified").innerText()).startsWith("0/9")) errors.push("readiness: SANDBOX must never count as verified in production");
  await page.locator('[data-testid="connection"][data-key="TIKTOK_SHOP"]').screenshot({ path: OUT + "25-arranque-tiktok.png" });

  // Phase 10 · stage 2: learning loop (calibrate → proposal with backtest and shadow → CEO accepts → policy in force → back to the code policy)
  await page.goto(BASE + "/aprendizaje");
  if (await page.getByTestId("load-sandbox").count()) {
    await page.locator('[data-testid="load-sandbox"] button').first().click();
    await page.locator('[data-testid="load-sandbox-result"] [role="status"]').first().waitFor({ timeout: 30000 });
  }
  await page.locator('[data-testid="calibrate"] button').click();
  await page.locator('[data-testid="calibrate-result"] [role="status"]').waitFor({ timeout: 60000 });
  console.log("calibrate:", await page.locator('[data-testid="calibrate-result"] [role="status"]').innerText());
  await page.reload();
  console.log("learning: policy", await page.getByTestId("active-version").innerText(), "| status", await page.getByTestId("proposal-status").innerText(),
    "| changes", await page.getByTestId("change").count(), "| launches", await page.getByTestId("launch-row").count(),
    "| kpis", (await page.getByTestId("learning-kpis").innerText()).replace(/\s+/g, " ").slice(0, 160));
  await page.screenshot({ path: OUT + "25-aprendizaje.png", fullPage: true });
  await page.getByTestId("accept").click();
  // the page re-renders with the decision (the form goes away): wait for the new status
  await page.locator('[data-testid="proposal"][data-status="ACCEPTED"]').waitFor({ timeout: 30000 });
  console.log("accept:", await page.getByTestId("proposal-status").innerText());
  const inForce = await page.getByTestId("active-version").innerText();
  if (!/-cal\./.test(inForce)) throw new Error(`accepted policy not in force: ${inForce}`);
  await page.goto(BASE + "/");
  console.log("panel policy:", (await page.locator("header p").first().innerText()).slice(0, 80));
  await page.goto(BASE + "/aprendizaje");
  await page.locator('[data-testid="revert"] button').click();
  await page.locator('[data-testid="policy-in-force"]').filter({ hasNotText: "-cal." }).waitFor({ timeout: 30000 });
  console.log("revert: policy", await page.getByTestId("active-version").innerText());

  // Phase 11 · stages 1-2: real sales of the followed launches (read now → drafts with Amazon Ads → the CEO confirms → launch result)
  await page.goto(BASE + "/aprendizaje");
  const badge = async () => ((await page.getByTestId("learning-badge").count()) ? await page.getByTestId("learning-badge").innerText() : "0");
  await page.locator('[data-testid="read-sales"] button').click();
  await page.locator('[data-testid="read-sales-result"] [role="status"]').waitFor({ timeout: 60000 });
  console.log("read sales:", await page.locator('[data-testid="read-sales-result"] [role="status"]').innerText());
  await page.reload();
  const rowsBy = async (st) => page.locator(`[data-testid="tracking-row"][data-status="${st}"]`).count();
  const confirmedBefore = await rowsBy("CONFIRMED");
  console.log("sales rows:", await page.getByTestId("tracking-row").count(), "| awaiting TACoS", await rowsBy("READY"), "| learning badge", await badge());
  // Mejora 6 · FBA stock cover and reorder point next to each Amazon reading (SANDBOX: the containers must reorder)
  const stock = await page.getByTestId("stock-cell").evaluateAll((cs) => cs.map((c) => c.dataset.status));
  if (!stock.some((x) => x === "REORDER_NOW" || x === "STOCKOUT_RISK")) throw new Error(`stock: ningún lanzamiento pide reposición (${stock.join(",")})`);
  console.log("stock:", stock.join(" "), "| pedido:", (await page.getByTestId("stock-order").first().innerText()).slice(0, 90));
  // Phase 11 · stage 2: Amazon rows bring ACOS/TACoS from Amazon Ads (pre-filled); TikTok stays manual
  const adsBy = async (st) => page.locator(`[data-testid="ads-figures"][data-status="${st}"]`).count();
  console.log("ads: read", await adsBy("READ"), "| manual (no ads API)", await adsBy("NONE"));
  const ready = page.locator('[data-testid="tracking-row"][data-status="READY"]').filter({ has: page.getByTestId("tacos-from-ads") }).first();
  const prefilled = await ready.locator('input[name="tacos"]').inputValue();
  console.log("ads prefill: TACoS", prefilled, "% | ACOS", await ready.locator('input[name="acos"]').inputValue(), "% |", (await ready.getByTestId("ads-figures").innerText()).replace(/\s+/g, " "));
  if (!prefilled) throw new Error("TACoS not pre-filled from Amazon Ads");
  await ready.locator('input[name="rating"]').fill("4,5");
  await ready.locator('[data-testid="confirm-reading"] button[type="submit"]').click();
  await page.waitForFunction((n) => document.querySelectorAll('[data-testid="tracking-row"][data-status="CONFIRMED"]').length > n, confirmedBefore, { timeout: 30000 });
  console.log("confirmed: rows", await rowsBy("CONFIRMED"), "| awaiting TACoS", await rowsBy("READY"), "| learning badge", await badge());
  await page.getByTestId("launch-sales").screenshot({ path: OUT + "26-ventas-reales.png" });

  // F12: puesta en marcha (ruta de 9 pasos y comprobación del servidor)
  await page.goto(BASE + "/puesta-en-marcha");
  const states = await page.locator('[data-testid="golive-step"]').evaluateAll((els) => els.map((e) => e.dataset.state));
  if (states.length !== 9 || states[0] !== "DONE") throw new Error(`go-live route: ${states.join(",")}`);
  const blocks = await page.locator('[data-testid="preflight-check"][data-level="BLOCK"]').count();
  if (blocks) throw new Error(`preflight blocks: ${blocks}`);
  console.log("puesta en marcha:", states.join(","));
  await page.screenshot({ path: OUT + "27-puesta-en-marcha.png", fullPage: true });

  // F14 · mejora continua: the auditor finds the seeded drifts (forecast bias of the SANDBOX launches), the CEO accepts one
  await page.goto(BASE + "/mejora-continua");
  await page.click('[data-testid="audit-now"]');
  await page.waitForLoadState("networkidle");
  const items = page.locator('[data-testid="improvement"]');
  const keys = await items.evaluateAll((els) => els.map((e) => e.dataset.key));
  if (!keys.some((k) => k.startsWith("forecast:"))) throw new Error(`mejora continua: ${keys.join(",")}`);
  // the shared dev database keeps earlier runs' decisions: with nothing OPEN, dismiss an accepted one first and accept it again
  let key = await page.locator('[data-testid="improvement"][data-status="OPEN"]').first().getAttribute("data-key", { timeout: 3000 }).catch(() => null);
  if (!key) {
    key = await page.locator('[data-testid="improvement"][data-status="ACCEPTED"]').first().getAttribute("data-key");
    await page.locator(`[data-testid="improvement"][data-key="${key}"] [data-testid="improvement-dismiss"]`).click();
    await page.locator(`[data-testid="improvement"][data-key="${key}"][data-status="DISMISSED"]`).waitFor({ timeout: 15000 });
  }
  await page.locator(`[data-testid="improvement"][data-key="${key}"] [data-testid="improvement-accept"]`).click();
  await page.locator(`[data-testid="improvement"][data-key="${key}"][data-status="ACCEPTED"]`).waitFor({ timeout: 15000 });
  console.log("mejora continua:", keys.length, "mejoras · aceptada", key);
  await page.screenshot({ path: OUT + "28-mejora-continua.png", fullPage: true });

  // F15 · Configuración: 12 sources, every automatic task, the autopilot switch, one cycle and the CEO inbox
  await page.goto(BASE + "/configuracion");
  const sources = await page.locator('[data-testid="settings-connection"]').count();
  const autos = await page.locator('[data-testid="automation"]').count();
  if (sources !== 15 || autos !== 10) throw new Error(`configuración: ${sources} fuentes · ${autos} tareas`);
  // Mejora 9: worker heartbeat tile and the public health endpoint (no session needed, status words only)
  const workerStatus = await page.getAttribute('[data-testid="worker-health"]', "data-status");
  const health = await (await fetch(BASE + "/api/health")).json();
  if (!workerStatus || health.web !== "ok" || health.database !== "ok" || health.worker !== workerStatus) throw new Error(`health: ${workerStatus} ${JSON.stringify(health)}`);
  console.log("worker:", workerStatus, "| /api/health:", JSON.stringify(health));
  // Mejora 8: today's spend (SANDBOX costs nothing → never blocked)
  const spendBlocked = await page.getAttribute('[data-testid="spend"]', "data-blocked");
  const spendLines = await page.locator('[data-testid="spend-lines"] li').allInnerTexts();
  if (spendBlocked !== "false" || !spendLines.some((l) => /SANDBOX/.test(l))) throw new Error(`spend: ${spendBlocked} ${spendLines.join(" | ")}`);
  console.log("spend:", spendLines.join(" | "));
  const wasPaused = (await page.getAttribute('[data-testid="autopilot"]', "data-paused")) === "true";
  if (wasPaused) { await page.click('[data-testid="autopilot-toggle"]'); await page.locator('[data-testid="autopilot"][data-paused="false"]').waitFor({ timeout: 15000 }); }
  await page.click('[data-testid="autopilot-toggle"]');
  await page.locator('[data-testid="autopilot"][data-paused="true"]').waitFor({ timeout: 15000 });
  if (!(await page.locator('[data-testid="automation"][data-key="autopilot"]').innerText()).includes("En pausa")) throw new Error("la pausa no se ve en la tarea");
  await page.click('[data-testid="autopilot-toggle"]');
  await page.locator('[data-testid="autopilot"][data-paused="false"]').waitFor({ timeout: 15000 });
  const cyclesBefore = await page.locator('[data-testid="autopilot-cycles"] > li').first().innerText().catch(() => "");
  await page.click('[data-testid="autopilot-run"]');
  await page.waitForFunction((before) => { const li = document.querySelector('[data-testid="autopilot-cycles"] > li'); return li && li.textContent !== before; }, cyclesBefore, { timeout: 120000 });
  const cycleText = await page.locator('[data-testid="autopilot-cycles"] > li').first().innerText();
  const inboxItems = await page.locator('[data-testid="inbox-item"]').count();
  if (!(await page.locator('[data-testid="inbox-item"][data-kind="REORDER"]').count())) throw new Error("la bandeja no pide pagar la reposición");
  // F16 · the delegated CEO decided in that cycle (each decision with its reason and, for products, «Deshacer»)
  if ((await page.getAttribute('[data-testid="delegated"]', "data-delegated")) !== "true") throw new Error("decisiones no delegadas por defecto");
  const delegatedCount = await page.locator('[data-testid="delegated-decision"]').count();
  if (!delegatedCount) throw new Error("el CEO delegado no decidió nada");
  if (!/decisión\(es\)/.test(cycleText)) throw new Error("el ciclo no muestra decisiones");
  console.log("configuración:", sources, "fuentes ·", autos, "tareas · ciclo:", cycleText.split("\n")[0], "· decididas:", delegatedCount, "· te esperan:", inboxItems);
  await page.screenshot({ path: OUT + "29-configuracion.png", fullPage: true });

  // F17 · Top 5 y marcas: recompute now → at most 5 picks (or the honest shortfall), brand plans, history; 4 agents 24/7 in the org chart
  await page.goto(BASE + "/ganadores");
  await page.click('[data-testid="winners-recompute"]');
  await page.locator('[data-testid="winners-history"] li').first().waitFor({ timeout: 60000 });
  const picks = await page.locator('[data-testid="winner-pick"]').count();
  const shortfall = await page.locator('[data-testid="winners-shortfall"]').count();
  if (picks > 5 || (picks < 5 && !shortfall)) throw new Error(`top 5: ${picks} productos sin explicar por qué faltan`);
  const brandsShown = await page.locator('[data-testid="brand"]').count();
  console.log("top 5:", picks, "producto(s) · marcas:", brandsShown);
  await page.screenshot({ path: OUT + "30-ganadores.png", fullPage: true });
  await page.goto(BASE + "/sala-de-juntas");
  if (!(await page.getByText("Head of Platform & Results").count())) throw new Error("falta el departamento Plataforma y Resultados en el organigrama");
  if (!(await page.getByText("Director de Proyecto").count())) throw new Error("falta el Director de Proyecto en el organigrama");

  // Director de Proyecto: plan the first investment with 6.000 € → status, lot, PPC apart, scenarios, dated action plan
  await page.goto(BASE + "/director");
  await page.fill('[data-testid="director-budget"] input[name="productEur"]', "6.000");
  await page.fill('[data-testid="director-budget"] input[name="ppcCapEur"]', "");
  await page.click('[data-testid="director-budget"] button[type="submit"]');
  await page.locator('[data-testid="director-status"]').waitFor({ timeout: 60000 });
  await page.waitForLoadState("networkidle");
  const headline = await page.locator('[data-testid="director-headline"]').innerText();
  const hasPlan = await page.locator('[data-testid="director-actions"]').count();
  if (hasPlan) {
    const scen = await page.locator('[data-testid^="scenario-"]').count();
    if (scen !== 3) throw new Error(`director: ${scen} escenarios (esperaba 3)`);
    if (!(await page.locator('[data-testid="director-actions"]').getByText(/CEO · pago/).count())) throw new Error("director: el plan de acción no marca los pagos del CEO");
    if (!(await page.locator('[data-testid="director-lot"]').count()) || !(await page.locator('[data-testid="director-ppc"]').count())) throw new Error("director: falta el lote o el PPC");
    // the launch desk: 4 departments (import & customs, brand & legal, tax, sectors), tariff stress and profit after tax
    for (const k of ["IMPORT", "LOGISTICS", "QUALITY", "LEGAL", "TAX", "SECTORS"]) if (!(await page.locator(`[data-testid="desk-${k}"]`).count())) throw new Error(`director: falta el departamento ${k} de la mesa`);
    if (!(await page.locator('[data-testid="desk-tariff"]').count()) || !(await page.locator('[data-testid="desk-tax"]').count())) throw new Error("director: falta el estrés arancelario o el beneficio tras impuestos");
    if (!(await page.locator('[data-testid="desk-logistics"]').count()) || !(await page.locator('[data-testid="desk-quality"]').count())) throw new Error("director: falta el envío o la calidad del lote");
    console.log("director · mesa:", (await page.locator('[data-testid="launch-desk-headline"]').innerText()).slice(0, 140));
    // strict risk control: 7 drivers, worst case, combinations, data quality
    await page.locator('[data-testid="director-rigor"]').waitFor({ timeout: 10000 });
    const drivers = await page.locator('[data-testid="director-rigor-driver"]').count();
    if (drivers !== 7) throw new Error(`director: ${drivers} imprevistos en el control de riesgo (esperaba 7)`);
    console.log("director · riesgo:", (await page.locator('[data-testid="director-rigor-headline"]').innerText()).slice(0, 160));
    // the niche dossier with photos
    await page.click('[data-testid="director-dossier-link"]');
    await page.locator('[data-testid="dossier"]').waitFor({ timeout: 60000 });
    for (const k of ["why", "market", "competitors", "brands", "risks"]) if (!(await page.locator(`[data-testid="dossier-${k}"]`).count())) throw new Error(`informe del nicho: falta la sección ${k}`);
    const comps = await page.locator('[data-testid="dossier-competitor"]').count();
    const photos = await page.locator('[data-testid="dossier-competitors"] img').count();
    if (comps < 5) throw new Error(`informe del nicho: ${comps} competidores (esperaba al menos 5)`);
    if (photos < 1) throw new Error("informe del nicho: ninguna foto de la competencia");
    console.log(`informe del nicho: ${comps} competidores, ${photos} con foto ·`, (await page.locator('[data-testid="dossier-title"]').innerText()));
    // the creative studio: Head of Marketing + Head of Design with their 6 agents, the listing and the 7-image gallery
    await page.goto(BASE + "/director");
    await page.click('[data-testid="director-studio-link"]');
    await page.locator('[data-testid="studio"]').waitFor({ timeout: 60000 });
    const studioAgents = await page.locator('[data-testid="studio-agent"]').count();
    const shots = await page.locator('[data-testid="studio-shot"]').count();
    if (studioAgents !== 6 || shots !== 7) throw new Error(`estudio creativo: ${studioAgents} agentes y ${shots} imágenes (esperaba 6 y 7)`);
    const listingTitle = await page.getByTestId("studio-listing-title").innerText();
    if (listingTitle.length > 200) throw new Error(`estudio creativo: título de ${listingTitle.length} caracteres`);
    await page.screenshot({ path: OUT + "36-estudio.png", fullPage: true });
    console.log("estudio creativo:", studioAgents, "agentes ·", shots, "imágenes ·", listingTitle.slice(0, 80));
    // the ad brain: round of hooks × bodies × calls for the Director's product, demo results, winners and the next round
    await page.goto(BASE + "/director/anuncios");
    if (await page.locator('[data-testid="ads-start"]').count()) await page.click('[data-testid="ads-start"]');
    await page.locator('[data-testid="ads-hooks"]').waitFor({ timeout: 60000 });
    if (!(await page.locator('[data-testid="ads-analysis"]').count()) && (await page.locator('[data-testid="ads-demo"]').count())) await page.click('[data-testid="ads-demo"]');
    await page.locator('[data-testid="ads-top-hooks"] li').first().waitFor({ timeout: 60000 });
    const adHooks = await page.locator('[data-testid="ads-hooks"] tbody tr').count();
    const verdict = await page.getByTestId("ads-verdict").innerText();
    await page.screenshot({ path: OUT + "36b-cerebro-anuncios.png", fullPage: true });
    if (adHooks < 10) throw new Error(`cerebro de anuncios: ${adHooks} ganchos`);
    console.log("cerebro de anuncios:", adHooks, "ganchos ·", verdict.slice(0, 90));
    // the store: one niche, several sub-niches, one brand; the CEO picks the marketplaces (Walmart US shares the US import)
    await page.goto(BASE + "/director");
    await page.click('[data-testid="director-store-link"]');
    await page.locator('[data-testid="store"]').waitFor({ timeout: 60000 });
    if ((await page.locator('[data-testid="store-subniche"]').count()) < 1) throw new Error("tienda: ningún sub-nicho con stock");
    await page.locator('[data-testid="store-form"] input[value="WALMART_US"]').check();
    await page.click('[data-testid="store-submit"]');
    await page.locator('[data-testid="store-market"]', { hasText: "WALMART_US" }).first().waitFor({ timeout: 120000 });
    console.log("tienda:", (await page.getByTestId("store-status").innerText()), "·", await page.locator('[data-testid="store-subniche"]').count(), "sub-nichos ·", (await page.locator('[data-testid="store-market"]', { hasText: "WALMART_US" }).first().innerText()).replace(/\s+/g, " "));
    await page.screenshot({ path: OUT + "39-tienda.png", fullPage: true });
    await page.locator('[data-testid="store-form"] input[value="WALMART_US"]').uncheck();
    await page.click('[data-testid="store-submit"]');
    await page.waitForLoadState("networkidle");
    await page.goto(BASE + "/director");
  }
  // the whole team works for the project: 33 nodes (+ the sector specialists) with their status; «put the team to work now» runs a cycle with the Director's orders
  const members = await page.locator('[data-testid="team-member"]').count();
  if (members < 42) throw new Error(`director: ${members} miembros del equipo (esperaba al menos 42)`);
  await page.click('[data-testid="director-team-now"]');
  await page.locator('[data-testid="director-team-summary"]').waitFor({ timeout: 120000 });
  await page.waitForLoadState("networkidle");
  const teamSummary = await page.locator('[data-testid="director-team-summary"]').innerText();
  if (!/equipo/i.test(teamSummary)) throw new Error("director: sin resumen del equipo");
  console.log("director · equipo:", teamSummary.slice(0, 140));
  console.log("director:", headline.slice(0, 140));
  await page.screenshot({ path: OUT + "30b-director.png", fullPage: true });

  // Jarvis answers about the Director's plan (project_plan), no department agents
  await page.goto(BASE + "/jarvis");
  await page.fill('textarea[name="message"]', "¿Cómo va el proyecto de la primera inversión?");
  await page.click('button:has-text("Enviar")');
  await page.getByTestId("jarvis-answer").first().waitFor({ timeout: 30000 });
  const projectAnswer = await page.getByTestId("jarvis-answer").first().innerText();
  if (!projectAnswer.includes("Primera inversión")) throw new Error("jarvis: no responde con el plan del Director");
  console.log("jarvis · proyecto:", projectAnswer.replace(/\s+/g, " ").slice(0, 160));

  // Mejora 5 · competitor watch: a second Xray export of the e2e niche → series in the lab (new entrant marked) and event alerts
  await page.goto(nicheUrl);
  await page.setInputFiles("#file-XRAY", FIX + "xray-silicone-containers-2.csv");
  await page.getByText(/Entregado a Agente/).first().waitFor({ timeout: 15000 });
  const watchMsg = (await page.getByText(/Vigilancia de competidores: \d+/).count()) ? await page.getByText(/Vigilancia de competidores: \d+/).first().innerText() : "sin alertas nuevas";
  const nicheId = nicheUrl.split("/nichos/")[1].split(/[?#]/)[0];
  await page.goto(`${BASE}/laboratorio?n=${nicheId}`);
  const snaps = await page.getAttribute('[data-testid="competitor-watch"]', "data-snapshots");
  if (snaps !== "2") throw new Error(`competidores: ${snaps} exports en el laboratorio (esperaba 2)`);
  const entrants = await page.locator('[data-testid="competitor-row"][data-new="1"]').count();
  if (!entrants) throw new Error("competidores: no aparece el nuevo competidor");
  console.log("competitors:", await page.getByTestId("competitor-row").count(), "rows ·", entrants, "new ·", watchMsg.replace(/\s+/g, " ").slice(0, 90));
  await page.screenshot({ path: OUT + "31-competidores.png", fullPage: true });

  // Mejora 10 · users with roles and the audit trail (open access in the smoke: the actor is «Acceso abierto», an owner)
  if ((await page.getAttribute('[data-testid="who"]', "data-role")) !== "OWNER") throw new Error("roles: falta el indicador de quién eres");
  await page.goto(BASE + "/usuarios");
  const smokeEmail = `lector.${Date.now().toString(36)}@example.com`;
  const createForm = page.getByTestId("user-create");
  await createForm.locator('input[name="name"]').fill("Lector smoke");
  await createForm.locator('input[name="email"]').fill(smokeEmail);
  await createForm.locator('select[name="role"]').selectOption("VIEWER");
  await createForm.locator('input[name="password"]').fill("clave-del-lector-1");
  await createForm.getByRole("button", { name: "Crear usuario" }).click();
  await page.getByTestId("users-ok").waitFor({ timeout: 15000 });
  const row = page.locator(`[data-testid="user-row"][data-email="${smokeEmail}"]`);
  if ((await row.getAttribute("data-role")) !== "VIEWER") throw new Error("usuarios: el lector no aparece con su rol");
  await row.getByTestId("user-toggle").click();
  await page.locator(`[data-testid="user-row"][data-email="${smokeEmail}"][data-active="0"]`).waitFor({ timeout: 15000 });
  await page.screenshot({ path: OUT + "32-usuarios.png", fullPage: true });
  await page.goto(BASE + "/auditoria?action=UserAction");
  const auditRows = await page.getByTestId("audit-row").count();
  if (auditRows < 2) throw new Error(`auditoría: ${auditRows} eventos de usuarios (esperaba crear + desactivar)`);
  const auditText = await page.getByTestId("audit-row").first().innerText();
  if (auditText.includes("clave-del-lector")) throw new Error("auditoría: aparece una contraseña");
  await page.goto(BASE + "/auditoria");
  console.log("users + audit:", auditRows, "user events ·", await page.getByTestId("audit-row").count(), "events in total");
  await page.screenshot({ path: OUT + "33-auditoria.png", fullPage: true });

  // Agente de Contacto con Proveedores: run it, read a pasted reply into a quote
  await page.goto(BASE + "/");
  await page.getByTestId("live-autonomy").waitFor({ timeout: 30000 });
  if (!(await page.getByTestId("swarm-network").count())) throw new Error("centro de mando: falta la red del enjambre");
  await page.goto(BASE + "/proveedores");
  await page.getByTestId("outreach-run").click();
  await page.getByTestId("thread-status").first().waitFor({ timeout: 30000 });
  const factories = await page.getByTestId("outreach-factory").count();
  if (factories < 1) throw new Error("proveedores: ninguna fábrica seleccionada");
  await page.locator('[data-testid="outreach-factory"] summary').first().click();
  const rfq = await page.getByTestId("rfq-body").first().innerText();
  if (!/FOB price per unit/.test(rfq)) throw new Error("proveedores: la solicitud de cotización no pide el precio FOB");
  await page.locator('[data-testid="reply-form"] textarea').first().fill("Thanks for your inquiry. Our FOB price is US$2.35/pc for 1,000 pcs. MOQ: 500 pcs. Production lead time 25 days after deposit. Sample cost USD 40.");
  await page.locator('[data-testid="reply-form"] button[type="submit"]').first().click();
  await page.getByTestId("reply-done").first().waitFor({ timeout: 30000 });
  console.log("proveedores:", factories, "fábrica(s) ·", (await page.getByTestId("reply-done").first().innerText()).slice(0, 90));
  await page.screenshot({ path: OUT + "37-proveedores.png", fullPage: true });

  // El Cerebro: it thinks (key results, thoughts, orders) and a cycle it commands is recorded
  await page.goto(BASE + "/cerebro");
  await page.getByTestId("brain-viz").waitFor({ timeout: 30000 });
  if ((await page.getByTestId("brain-kr").count()) !== 8) throw new Error("cerebro: no están los 8 resultados clave");
  if ((await page.locator('[data-testid="brain-thoughts"] li').count()) < 4) throw new Error("cerebro: el razonamiento está incompleto");
  const lastCycle = await page.evaluate(() => document.querySelector("[data-cycle]")?.getAttribute("data-cycle") ?? "");
  await page.getByTestId("brain-think").click();
  await page.waitForFunction((id) => { const c = document.querySelector("[data-cycle]")?.getAttribute("data-cycle"); return !!c && c !== id; }, lastCycle, { timeout: 120000 });
  console.log("cerebro:", (await page.getByTestId("brain-progress").innerText()).replace(/\s+/g, " "), "·", await page.getByTestId("brain-order").count(), "órdenes ·", await page.locator('[data-testid="brain-history"] li').count(), "ciclos");
  await page.screenshot({ path: OUT + "38-cerebro.png", fullPage: true });

  // Escáner de catálogo: sweep every marketplace, analyse every product one by one, open one
  await page.goto(BASE + "/escaner");
  await page.locator("#keywords").fill("pet accessories, kitchen gadgets");
  const prevScan = (await page.getByTestId("scanner").getAttribute("data-scan")) ?? "";
  await page.getByTestId("scan-start").click();
  await page.waitForFunction((prev) => { const el = document.querySelector('[data-testid="scanner"]'); const id = el?.getAttribute("data-scan"); const st = el?.getAttribute("data-scan-status");
    return !!id && id !== prev && st !== "RUNNING"; }, prevScan, { timeout: 240000 });
  if ((await page.getByTestId("scanner").getAttribute("data-scan-status")) === "FAILED") throw new Error("escáner: el barrido falló");
  await page.getByTestId("scan-products").waitFor({ timeout: 30000 });
  const scanned = await page.getByTestId("scan-product").count();
  const coverage = await page.locator('[data-testid="scan-coverage"] tbody tr').count();
  if (scanned < 20 || coverage !== 12) throw new Error(`escáner: ${scanned} productos · ${coverage} marketplaces`);
  await page.locator("#verdict").selectOption("CANDIDATO");
  await page.locator('[data-testid="scan-filter"] button[type="submit"]').click();
  await page.waitForURL(/verdict=CANDIDATO/);
  const candidates = await page.getByTestId("scan-product").count();
  if (await page.locator('[data-verdict]:not([data-verdict="CANDIDATO"])').count()) throw new Error("escáner: el filtro de veredicto no filtra");
  await page.locator('[data-testid="scan-product"] a').first().click();
  await page.getByTestId("catalog-ladder").waitFor({ timeout: 30000 });
  console.log("escáner:", scanned, "productos ·", coverage, "marketplaces ·", candidates, "candidatos ·", (await page.getByTestId("catalog-next").innerText()).slice(0, 80));
  await page.screenshot({ path: OUT + "39-escaner-producto.png", fullPage: true });

  // Analista de vendedores: re-reads every seller, the niches' competition and the contested products
  await page.goto(BASE + "/vendedores");
  await page.getByTestId("sellers-run").click();
  await page.waitForURL(/\/vendedores$/, { timeout: 60000 });
  await page.getByTestId("sellers-kpis").waitFor({ timeout: 30000 });
  const sellerRows = await page.getByTestId("sellers-row").count();
  const nicheRows = await page.getByTestId("sellers-niche").count();
  if (sellerRows < 10) throw new Error(`vendedores: ${sellerRows} vendedores (esperaba al menos 10)`);
  if (nicheRows < 1) throw new Error("vendedores: ninguna fila de competencia por nicho");
  if (!(await page.getByTestId("sellers-newcomer").count())) throw new Error("vendedores: ningún vendedor nuevo en los datos de demostración");
  if (!(await page.getByTestId("sellers-contested-row").count())) throw new Error("vendedores: sin productos con competencia");
  await page.screenshot({ path: OUT + "40-vendedores.png", fullPage: true });
  await page.locator('[data-testid="sellers-newcomer"] a').first().click();
  await page.getByTestId("seller-investments").waitFor({ timeout: 30000 });
  console.log("vendedores:", sellerRows, "vendedores ·", nicheRows, "nichos ·", await page.locator("[data-testid=seller-detail] h1").first().innerText());

  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto(BASE + "/");
  await page.screenshot({ path: OUT + "4-panel-dark.png", fullPage: true });
  console.log("errors:", errors);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
