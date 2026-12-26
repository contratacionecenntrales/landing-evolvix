import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseHelium10, readSandboxFixture, readSandboxLaunchFixtures, buildSignals } from "@evolvix/connectors";
import { evaluateCandidate, SILICONE_CONTAINERS } from "@evolvix/gatekeeper";
import { AgentRuntime, SandboxProvider, sandboxContext, SILICONE_QUOTES, SILICONE_REVIEWS } from "@evolvix/agents";
import { HashingEmbedder, JarvisCore, JarvisMemory, SandboxJarvisLlm, type JarvisEvent } from "@evolvix/jarvis";
import { PrismaClient } from "@prisma/client";
import { activeGatekeeperPolicy, createAgentRuntime, createConnectionsRuntime, createGoLiveRuntime, createHeartbeatRuntime, createImprovementRuntime, createLearningRuntime, createDemandRuntime, createRepos, createReviewMiningRuntime, createOpsRuntime, createAutopilotRuntime, createPortfolioRuntime, createSpendRuntime, createSwarmRuntime, createWinnersRuntime, createCompetitorWatchRuntime, createAccessRuntime, createDirectorRuntime, summarizeArgs, verifyPassword, startOfLocalDay } from "../src/index.js";
import { AUTOPILOT_POLICY, DELEGATION_POLICY, OPS_POLICY, WINNERS_POLICY, type TopPicksReport } from "@evolvix/ops";
import { agentQueue, startAgentWorker } from "@evolvix/ops/bull";
import { SANDBOX_LISTINGS } from "@evolvix/marketplaces";
import { NECK_FAN, SANDBOX_CANDIDATES } from "@evolvix/gatekeeper";

const url = process.env.TEST_DATABASE_URL;
const db = url ? new PrismaClient({ datasources: { db: { url } } }) : undefined;

describe.skipIf(!url)("repositories (PostgreSQL integration)", () => {
  const repos = createRepos(db!);
  let projectId = "";

  beforeAll(async () => {
    const p = await repos.projects.create({ name: "  Contenedores silicona  ", marketplace: "AMAZON_US", establishedBrands: ["Kitchtic", " Kitchtic", ""] });
    projectId = p.id;
  });
  afterAll(async () => { await db!.$disconnect(); });

  it("creates projects with clean brand lists", async () => {
    const p = await repos.projects.get(projectId);
    expect(p!.name).toBe("Contenedores silicona");
    expect(p!.establishedBrands).toEqual(["Kitchtic"]);
    await expect(repos.projects.create({ name: " ", marketplace: "AMAZON_US" })).rejects.toThrow();
  });

  it("stores an upload with its owner agent and every row (valid + rejected)", async () => {
    const bad = readSandboxFixture("xray-silicone-containers.csv").replace("B0D5L8K3TF", "BADASIN");
    const parsed = parseHelium10(bad, { fileName: "xray.csv", expected: "XRAY" });
    const imp = await repos.imports.saveParsed(projectId, parsed);
    expect(imp).toMatchObject({ source: "HELIUM10_XRAY", assignedAgent: "HUNTER", rowsOk: 10, rowsRejected: 1, status: "SUCCEEDED" });
    const rejected = await repos.imports.rejectedRows(imp.id);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]!.errors[0]).toMatch(/asin/);
  });

  it("a new upload of the same report supersedes the previous one", async () => {
    const parsed = parseHelium10(readSandboxFixture("xray-silicone-containers.csv"), { fileName: "xray-v2.csv", expected: "XRAY" });
    await repos.imports.saveParsed(projectId, parsed);
    const all = await db!.dataImport.findMany({ where: { projectId, source: "HELIUM10_XRAY" } });
    expect(all).toHaveLength(2);
    expect(all.filter((i) => i.supersededAt === null).map((i) => i.fileName)).toEqual(["xray-v2.csv"]);
  });

  it("rebuilds active rows that feed buildSignals identically to the parser output", async () => {
    for (const [file, report] of [["cerebro-silicone-containers.csv", "CEREBRO"], ["magnet-silicone-containers.csv", "MAGNET"]] as const) {
      await repos.imports.saveParsed(projectId, parseHelium10(readSandboxFixture(file), { fileName: file, expected: report }));
    }
    const rows = await repos.imports.activeRows(projectId);
    expect(Object.keys(rows).sort()).toEqual(["CEREBRO", "MAGNET", "XRAY"]);
    expect(rows.XRAY).toHaveLength(11);
    expect(rows.CEREBRO![0]!.asinRanks).toEqual({ B0C7K2M4QX: 1, B0B1R8TQ2N: 4, B0CJ4H9W2R: 11 });
    const fromDb = buildSignals({ xray: rows.XRAY, cerebro: rows.CEREBRO, magnet: rows.MAGNET });
    const direct = buildSignals({
      xray: parseHelium10(readSandboxFixture("xray-silicone-containers.csv"), { fileName: "x" }).rows,
      cerebro: parseHelium10(readSandboxFixture("cerebro-silicone-containers.csv"), { fileName: "c" }).rows,
      magnet: parseHelium10(readSandboxFixture("magnet-silicone-containers.csv"), { fileName: "m" }).rows,
    });
    expect(fromDb.signals).toEqual(direct.signals);
  });

  it("records refused uploads", async () => {
    const f = await repos.imports.recordFailure(projectId, "MAGNET", "wrong.csv", "parece Cerebro");
    expect(f).toMatchObject({ status: "FAILED", assignedAgent: "LISTING" });
    const list = await repos.projects.list();
    const mine = list.find((p) => p.id === projectId)!;
    expect(mine.imports.map((i) => i.source).sort()).toEqual(["HELIUM10_CEREBRO", "HELIUM10_MAGNET", "HELIUM10_XRAY"]);
  });

  it("persists a full auditable evaluation and re-evaluates the same product", async () => {
    const result = evaluateCandidate(SILICONE_CONTAINERS, { evaluatedAt: "2026-12-06T00:00:00Z" });
    const saved = await repos.evaluations.save({ input: SILICONE_CONTAINERS, result, projectId });
    expect(saved.product.stage).toBe("REVIEW");
    const loaded = await repos.evaluations.get(saved.id);
    expect(loaded!.result.inputHash).toBe(result.inputHash);
    expect(Number(loaded!.totalScore)).toBeCloseTo(result.totalScore, 2);
    expect(await db!.metricScore.count({ where: { evaluationId: saved.id } })).toBe(12);
    expect(await db!.marketListing.count({ where: { productId: saved.productId } })).toBe(5);

    const worse = structuredClone(SILICONE_CONTAINERS);
    worse.legal.patentRisk = "HIGH";
    const r2 = evaluateCandidate(worse, { evaluatedAt: "2026-12-07T00:00:00Z" });
    const again = await repos.evaluations.save({ input: worse, result: r2, productId: saved.productId });
    expect(again.productId).toBe(saved.productId);
    expect(again.product.stage).toBe("REJECTED");
    expect(await db!.marketListing.count({ where: { productId: saved.productId } })).toBe(5);
    // the shared test DB keeps growing (many later evaluations): the newest-first list is checked for order, the row by id
    const list = await repos.evaluations.list(500);
    expect((await repos.evaluations.get(again.id))!.result.inputHash).toBe(r2.inputHash);
    const times = list.map((e) => e.evaluatedAt.getTime());
    expect(times).toEqual([...times].sort((a, b) => b - a));
  });

  it("persists an agent run tree (Hunter → Compliance consult) with ordered traces", async () => {
    let t = 0;
    const clock = () => new Date(Date.UTC(2026, 11, 6, 12, 0, 0, t++));
    const runtime = new AgentRuntime({ llm: new SandboxProvider(), store: repos.agentRuns, clock });
    const context = { ...(await sandboxContext("2026-12-06T12:00:00.000Z")), projectId };
    const r = await runtime.run({ agent: "HUNTER", objective: "Evalúa el candidato.", context });
    expect(r.status).toBe("SUCCEEDED");

    const run = await repos.agentRuns.get(r.runId);
    expect(run).toMatchObject({ agent: "HUNTER", status: "SUCCEEDED", mode: "SANDBOX", model: "sandbox-deterministic", projectId });
    expect(run!.policyVersion).toBe("evolvix-agents-2026.12+evolvix-2026.12");
    expect((run!.output as { recommendation: string }).recommendation).toBe(r.report!.recommendation);
    expect(run!.messages[0]!.role).toBe("user");
    expect(run!.messages.filter((m) => m.role === "tool").map((m) => m.toolName)).toEqual([...r.toolCalls.map((c) => c.name), "submit_report"]);
    expect(run!.children).toHaveLength(1);
    expect(run!.children[0]).toMatchObject({ agent: "COMPLIANCE", status: "SUCCEEDED", parentRunId: r.runId });
    expect(run!.children[0]!.messages.length).toBeGreaterThan(2);

    const list = await repos.agentRuns.list({ projectId });
    expect(list.map((x) => x.id)).toContain(r.runId);
    expect(list.map((x) => x.id)).not.toContain(r.children[0]!.runId);
    expect(list.find((x) => x.id === r.runId)!._count.children).toBe(1);
  });

  it("pgvector memory: upsert by sourceKey, cosine search scoped by model, kind and product", async () => {
    const model = `test-hash-${Date.now()}`; // isolates this run's vectors in the shared test DB
    const e = new HashingEmbedder();
    const embed = (t: string) => e.embedOne(t);
    const at = new Date("2026-12-06T10:00:00Z");
    const key = `test:${model}:margin`;
    const a = await repos.memory.upsert({ kind: "RISK_CRITERIA", content: "Margen neto mínimo del 30 %", embedding: embed("Margen neto mínimo del 30 %"), embeddingModel: model, sourceKey: key, createdAt: at });
    const b = await repos.memory.upsert({ kind: "RISK_CRITERIA", content: "Margen neto mínimo del 32 %", embedding: embed("Margen neto mínimo del 32 %"), embeddingModel: model, sourceKey: key, createdAt: at });
    expect(a.created).toBe(true);
    expect(b).toEqual({ id: a.id, created: false });
    const product = await db!.product.findFirstOrThrow({ where: { projectId } });
    await repos.memory.upsert({ kind: "PRODUCT_NOTE", content: "Margen neto: negociar la tapa reforzada", productId: product.id, embedding: embed("Margen neto: negociar la tapa reforzada"), embeddingModel: model, createdAt: at });
    await repos.memory.upsert({ kind: "SUPPLIER_NOTE", content: "Ningbo cierra en Año Nuevo chino", embedding: embed("Ningbo cierra en Año Nuevo chino"), embeddingModel: model, createdAt: at });

    const q = embed("margen neto mínimo");
    const hits = await repos.memory.search(q, { embeddingModel: model, limit: 10 });
    expect(hits).toHaveLength(3);
    expect(hits[0]!.content).toBe("Margen neto mínimo del 32 %");
    // Same cosine as computed in TypeScript.
    expect(hits[0]!.score).toBeCloseTo(q.reduce((s2, x, i) => s2 + x * embed("Margen neto mínimo del 32 %")[i]!, 0), 5);
    expect((await repos.memory.search(q, { embeddingModel: model, kinds: ["SUPPLIER_NOTE"], limit: 5 })).map((h) => h.kind)).toEqual(["SUPPLIER_NOTE"]);
    const other = await repos.memory.search(q, { embeddingModel: model, productId: "not-this-product", limit: 5 });
    expect(other.some((h) => h.kind === "PRODUCT_NOTE")).toBe(false);
    expect(await repos.memory.search(q, { embeddingModel: `${model}-other`, limit: 5 })).toEqual([]);
  });

  it("datasets: identical pastes are not duplicated; the latest snapshot is active", async () => {
    const product = await db!.product.findFirstOrThrow({ where: { projectId } });
    const first = await repos.datasets.save(product.id, "COMPETITOR_REVIEWS", SILICONE_REVIEWS);
    const same = await repos.datasets.save(product.id, "COMPETITOR_REVIEWS", SILICONE_REVIEWS);
    expect(same).toEqual({ id: first.id, created: false });
    await repos.datasets.save(product.id, "SUPPLIER_QUOTES", SILICONE_QUOTES.slice(0, 1));
    await repos.datasets.save(product.id, "SUPPLIER_QUOTES", SILICONE_QUOTES);
    const active = await repos.datasets.active(product.id);
    expect(active.reviews).toHaveLength(SILICONE_REVIEWS.length);
    expect(active.quotes.map((q) => q.supplier)).toEqual(SILICONE_QUOTES.map((q) => q.supplier));
  });

  it("Jarvis turn over Postgres: child runs, conversation, proposal, CEO decision and memory", async () => {
    const result = evaluateCandidate(SILICONE_CONTAINERS, { evaluatedAt: "2026-12-06T00:00:00Z" });
    const saved = await repos.evaluations.save({ input: SILICONE_CONTAINERS, result, projectId });
    await repos.datasets.save(saved.productId, "COMPETITOR_REVIEWS", SILICONE_REVIEWS);
    await repos.datasets.save(saved.productId, "SUPPLIER_QUOTES", SILICONE_QUOTES);

    const ctx = await repos.jarvisData.agentContext(saved.id, new Date("2026-12-06T12:00:00Z"));
    expect(ctx!.keywords!.length).toBeGreaterThan(5); // the niche's active Cerebro + Magnet uploads
    expect(ctx!.reviews).toHaveLength(SILICONE_REVIEWS.length);
    expect(ctx!.quotes).toHaveLength(3);

    let t = 0;
    const clock = () => new Date(Date.UTC(2026, 11, 6, 13, 0, 0, t++));
    const memory = new JarvisMemory(new HashingEmbedder(), repos.memory);
    const core = new JarvisCore({ llm: new SandboxJarvisLlm(), agentLlm: new SandboxProvider(), store: repos.agentRuns, data: repos.jarvisData, memory, clock });
    const conversationId = `conv_test_${saved.id}`;
    const r = await core.ask({ message: "¿Pasa nuestros 12 filtros? Prepárame el escandallo", conversationId, focusEvaluationId: saved.id });
    expect(r.status).toBe("SUCCEEDED");
    expect(r.delegated.map((d) => [d.agent, d.status])).toEqual([["HUNTER", "SUCCEEDED"], ["SOURCING", "SUCCEEDED"], ["CFO", "SUCCEEDED"]]);
    expect(r.proposals[0]).toMatchObject({ evaluationId: saved.id, type: "HOLD" });

    const turns = await repos.agentRuns.conversation(conversationId);
    expect(turns).toHaveLength(1);
    expect(turns[0]).toMatchObject({ runId: r.runId, status: "SUCCEEDED", answer: r.answer });
    expect(turns[0]!.agents.map((a) => a.agent)).toEqual(["HUNTER", "SOURCING", "CFO"]);
    const jr = await repos.agentRuns.get(r.runId);
    expect(jr).toMatchObject({ agent: "JARVIS", conversationId, evaluationId: saved.id, productId: saved.productId });
    // the shared test DB keeps other tests' later turns: look past the default 100 to find this one
    expect((await repos.agentRuns.latestProposals(100_000)).get(saved.id)).toMatchObject({ runId: r.runId, type: "HOLD" });

    const conv = await db!.memoryEntry.findFirst({ where: { sourceKey: `jarvis-run:${r.runId}:${saved.id}` } });
    expect(conv).toMatchObject({ kind: "CONVERSATION", productId: saved.productId, embeddingModel: "evolvix-hash-v1" });

    const before = (await db!.product.findUniqueOrThrow({ where: { id: saved.productId } })).stage;
    const d = await repos.decisions.decide({ productId: saved.productId, evaluationId: saved.id, type: "APPROVE", rationale: "Adelante con Shenzhen SiliTech.", decidedBy: "CEO", decidedAt: new Date("2026-12-06T14:00:00Z"), jarvisRunId: r.runId });
    expect(d.decision).toMatchObject({ type: "APPROVE", stageBefore: before, stageAfter: "APPROVED", jarvisRunId: r.runId });
    const pipeline = await repos.jarvisData.pipeline();
    expect(pipeline.find((p) => p.productId === saved.productId)).toMatchObject({ stage: "APPROVED", lastDecision: { type: "APPROVE" } });
  });

  it("marketplace sync over Postgres: snapshots, fee quotes, re-evaluation, alerts and briefing", async () => {
    const productIds: string[] = [];
    for (const c of SANDBOX_CANDIDATES) {
      const e = await repos.evaluations.save({ input: c, result: evaluateCandidate(c, { evaluatedAt: new Date("2026-12-04T08:00:00Z") }), triggeredBy: "test" });
      productIds.push(e.productId);
      for (const l of SANDBOX_LISTINGS.filter((x) => x.candidateId === c.id)) await repos.ops.setExternalId(e.productId, l.marketplace, l.externalId);
    }
    const clock = { now: new Date("2026-12-05T08:00:00Z") };
    const rt = createOpsRuntime({ db: db!, env: {}, clock: () => clock.now });
    // REJECTED products (neck fan, office chair) are no longer synchronised
    expect((await repos.ops.listingsToSync(productIds)).map((l) => l.externalId).sort()).toEqual(
      ["1729587463920817215", "1729601245578934331", "5381927460", "B0C7K2M4QX", "B0C7K2M4QX", "B0C7K2M4QX", "B0D2W4H6PJ"]);

    const s1 = await rt.ops.syncMarketplaces({ trigger: "test", productIds });
    expect(s1).toMatchObject({ status: "SUCCEEDED", listings: 7, observations: 7, feeQuotes: 7 });
    const silicone = productIds[0]!;
    const stageBefore = (await db!.product.findUniqueOrThrow({ where: { id: silicone } })).stage;
    clock.now = new Date("2026-12-06T08:00:00Z");
    const s2 = await rt.ops.syncMarketplaces({ trigger: "test", productIds });
    expect(s2.reevaluated.map((r) => r.productId)).toEqual([silicone]);
    // a re-evaluation never moves the product through the pipeline
    expect((await db!.product.findUniqueOrThrow({ where: { id: silicone } })).stage).toBe(stageBefore);

    const latest = await repos.ops.latestEvaluation(silicone);
    expect(latest!.result.unitEconomics.AMAZON_UK!.fulfillmentFee).toBe(3.41);
    expect((await repos.ops.lastFeeQuote((await repos.ops.listingsToSync([silicone])).find((l) => l.marketplace === "AMAZON_UK")!.listingId)))
      .toMatchObject({ source: "SP_API_FEES_ESTIMATE", fulfillmentFee: 3.41, currency: "GBP", externalId: "B0C7K2M4QX" });

    const mine = await db!.alert.findMany({ where: { productId: { in: productIds } }, orderBy: { kind: "asc" } });
    expect(mine.map((a) => a.kind)).toEqual(["AMAZON_RETAIL_ENTERED", "BSR_WORSENED", "FEE_INCREASE", "OFFER_SURGE", "PRICE_DROP", "UNDERCUT"]);

    // idempotent: the same day again refreshes alerts without duplicating them (partial unique index)
    const s3 = await rt.ops.syncMarketplaces({ trigger: "test", productIds });
    expect(s3).toMatchObject({ alertsCreated: 0, reevaluated: [] });
    const retail = mine.find((a) => a.kind === "AMAZON_RETAIL_ENTERED")!;
    expect((await db!.alert.findUniqueOrThrow({ where: { id: retail.id } })).occurrences).toBe(2);
    await expect(db!.alert.create({ data: { ...retail, id: undefined, data: {} } })).rejects.toThrow(/Unique constraint/);

    // CEO acknowledges; the state alert stays active and is still not duplicated
    expect(await repos.ops.setAlertStatus(retail.id, "ACKNOWLEDGED", "CEO", new Date())).toBe(true);
    await rt.ops.syncMarketplaces({ trigger: "test", productIds });
    expect((await db!.alert.findUniqueOrThrow({ where: { id: retail.id } })).status).toBe("ACKNOWLEDGED");

    const b = await rt.ops.dailyBriefing("test");
    const rec = await db!.briefingRecord.findUniqueOrThrow({ where: { id: b.briefingId } });
    expect(rec.opsRunId).toBe(b.runId);
    expect((rec.alerts as Array<{ productId: string }>).some((a) => productIds.includes(a.productId))).toBe(true);
    const runs = await db!.opsRun.findMany({ where: { id: { in: [s1.runId, s2.runId, b.runId] } } });
    expect(runs.every((r) => r.status === "SUCCEEDED" && r.finishedAt)).toBe(true);
    expect(await db!.marketSnapshot.count({ where: { opsRunId: s2.runId } })).toBe(7);
  });

  it("cross-market Amazon study over Postgres: every product with an ASIN, images, reference ASIN override", async () => {
    const productIds: string[] = [];
    for (const c of SANDBOX_CANDIDATES) {
      const e = await repos.evaluations.save({ input: c, result: evaluateCandidate(c, { evaluatedAt: new Date("2026-12-04T08:00:00Z") }), triggeredBy: "test" });
      productIds.push(e.productId);
      for (const l of SANDBOX_LISTINGS.filter((x) => x.candidateId === c.id)) await repos.ops.setExternalId(e.productId, l.marketplace, l.externalId);
    }
    const rt = createOpsRuntime({ db: db!, env: {}, clock: () => new Date("2026-12-06T08:00:00Z") });
    // REJECTED products are studied too (markets change); the ASIN comes from the AMAZON_US listing
    expect((await repos.ops.studyTargets(productIds)).map((t) => t.asin)).toEqual(["B0C7K2M4QX", "B0CN7T5VXD", "B0BZ3QK8RM", "B0D2W4H6PJ"]);
    const s = await rt.ops.marketStudy({ trigger: "test", productIds });
    expect(s).toMatchObject({ status: "SUCCEEDED", products: 4, errors: [] });
    expect(s.studies.map((x) => [x.listed, x.viable, x.best])).toEqual([[7, 6, "AMAZON_FR"], [7, 0, null], [5, 0, null], [2, 0, null]]);

    const view = await repos.ops.productStudy(productIds[0]!);
    expect(view!.study).toMatchObject({ asin: "B0C7K2M4QX", policyVersion: "evolvix-ops-2026.12" });
    expect(view!.study!.images.map((i) => i.url)).toEqual(["/sandbox/amazon/B0C7K2M4QX-MAIN.svg", "/sandbox/amazon/B0C7K2M4QX-PT01.svg"]);
    expect(view!.study!.rows.find((r) => r.marketplace === "AMAZON_FR")!.economics!.template).toBe("AMAZON_DE");
    const run = await db!.opsRun.findUniqueOrThrow({ where: { id: s.runId } });
    expect(run).toMatchObject({ kind: "MARKET_STUDY", status: "SUCCEEDED" });
    const grid = (await repos.ops.productsWithStudies()).filter((p) => productIds.includes(p.id));
    expect(grid.every((p) => p.study && p.study.images.length === 2)).toBe(true);

    // a reference ASIN overrides the listings (here an ASIN that Amazon does not know → not listed anywhere)
    await repos.ops.setReferenceAsin(productIds[3]!, "B000000000");
    const s2 = await rt.ops.marketStudy({ trigger: "test", productIds: [productIds[3]!] });
    expect(s2.studies[0]).toMatchObject({ asin: "B000000000", listed: 0, viable: 0 });
    const g = await repos.ops.productStudy(productIds[3]!);
    expect(g!.history).toHaveLength(2);
    expect(g!.study!.rows.every((r) => r.classification === "SIN_PRESENCIA")).toBe(true);
  });

  it("F6: misión del enjambre sobre Postgres (organigrama, tareas, eventos en serie, informes, brief, Hunter con Helium 10)", async () => {
    expect(await repos.swarm.syncHierarchy()).toBe(56);
    const marketsHead = await db!.agentHierarchy.findUniqueOrThrow({ where: { key: "HEAD_MARKETS" }, include: { subordinates: true } });
    expect(marketsHead.subordinates.map((s) => s.key).sort()).toEqual(["SQUAD_DE", "SQUAD_ES", "SQUAD_FR", "SQUAD_IT", "SQUAD_PT", "SQUAD_UK", "SQUAD_US"]);
    const head = await db!.agentHierarchy.findUniqueOrThrow({ where: { key: "HEAD_MARKET_INTEL" }, include: { subordinates: true } });
    expect(head).toMatchObject({ level: 2, reportsTo: "JARVIS" });
    expect(head.subordinates.map((s) => s.key).sort()).toEqual(["HUNTER", "SCOUT_ARBITRAGE", "SCOUT_FACTORY", "SCOUT_META", "SCOUT_TIKTOK", "SELLER_ANALYST"]);

    const pets = await repos.projects.create({ name: "Mascotas enjambre test", marketplace: "AMAZON_US" });
    for (const [report, file] of [["XRAY", "xray-pet-accessories.csv"], ["CEREBRO", "cerebro-pet-accessories.csv"]] as const) {
      await repos.imports.saveParsed(pets.id, parseHelium10(readSandboxFixture(file), { fileName: file, expected: report }));
    }
    const at = new Date("2026-12-06T09:00:00Z");
    const swarm = createSwarmRuntime({ db: db!, env: { EVOLVIX_SANDBOX_LATENCY: "off" }, clock: () => at, runner: "cli" });
    const before = await repos.swarm.lastEventId();
    const { missionId, mode } = await swarm.launch("Investiga el nicho de accesorios para mascotas en USA y Europa", { projectId: pets.id });
    expect(mode).toBe("created");
    const r = await swarm.run(missionId);
    expect(r.status).toBe("SUCCEEDED");

    const view = await repos.swarm.missionView(missionId);
    expect(view!.mission).toMatchObject({ status: "SUCCEEDED", mode: "SANDBOX" });
    expect(view!.tasks).toHaveLength(7);
    expect(view!.tasks.every((t) => t.status === "SUCCEEDED" && t.progress === 1)).toBe(true);
    expect(view!.reports.map((x) => x.kind).sort()).toEqual(["ARBITRAGE", "FACTORY", "HELIUM10", "META_ADS", "TIKTOK"]);
    expect(view!.brief!.opportunities[0]!.name).toMatch(/Slicker Brush/);
    expect(view!.brief!.nicheContext.helium10?.competitors).toBe(9);
    expect(view!.mission.review!.proposals.find((p) => /GPS/.test(p.name))!.action).toBe("DISCARD");
    // the stream cursor: serial ids, in order, readable from any process
    const ids = view!.events.map((e) => e.id);
    expect(ids).toEqual([...ids].sort((a, b) => a - b));
    expect(ids[0]!).toBeGreaterThan(before);
    const tail = await repos.swarm.eventsAfter(ids[ids.length - 5]!, missionId);
    expect(tail).toHaveLength(4);
    expect(tail.at(-1)!.type).toBe("mission.completed");
    expect((await repos.swarm.latestReport("TIKTOK", missionId))!.report.items.length).toBeGreaterThan(5);

    // Command Center: Jarvis' digest, the Kanban (proposal column until the CEO decides) and the decision history
    const digest = (await repos.swarm.missionDigests(5)).find((d) => d.missionId === missionId)!;
    expect(digest.proposals.length).toBe(view!.brief!.opportunities.length);
    const brush = view!.brief!.opportunities[0]!;
    let card = (await repos.swarm.opportunityBoard()).find((c) => c.opportunity.key === brush.key)!;
    // (the test DB keeps earlier runs with the same fixed clock: assert only on what this test writes)
    expect(card.proposal).toMatchObject({ action: "VALIDATE" });
    const t0 = Date.now(); // decisions are the CEO's real time (earlier runs of this test used the same mission clock)
    await repos.swarm.decideOpportunity({ missionId, opportunityKey: brush.key, action: "MORE_DATA", note: "esperar a la segunda lectura", decidedAt: new Date(t0) });
    await repos.swarm.decideOpportunity({ missionId, opportunityKey: brush.key, action: "APPROVE", projectId: pets.id, decidedAt: new Date(t0 + 1000) });
    card = (await repos.swarm.opportunityBoard()).find((c) => c.opportunity.key === brush.key)!;
    expect(card.decision).toMatchObject({ action: "APPROVE", project: { id: pets.id } });
    const rows = await db!.opportunityDecision.findMany({ where: { missionId }, orderBy: { decidedAt: "asc" } });
    expect(rows.map((x) => [x.action, x.proposedAction])).toEqual([["MORE_DATA", "VALIDATE"], ["APPROVE", "VALIDATE"]]);
    await expect(repos.swarm.decideOpportunity({ missionId, opportunityKey: "no-existe", action: "DISCARD", decidedAt: at })).rejects.toThrow(/no encontrada/);
    const summaries = await repos.swarm.managerSummaries();
    expect(summaries.market).not.toBeNull();
  });

  it("F7: análisis masivo sobre Postgres (lote, resultado auditable, nueva ronda con delta, promoción de un finalista)", async () => {
    const at = new Date("2026-12-07T09:00:00.000Z");
    const rt = createPortfolioRuntime({ db: db!, env: {}, clock: () => at, runner: "cli" });
    const tag = `t${Date.now()}`;
    const batch = SANDBOX_CANDIDATES.map((c) => ({ ...c, id: `${tag}-${c.id}` }));
    const first = await rt.start({ name: `Lote ${tag}`, source: "CSV", fileName: "lote.csv", trigger: "test", candidates: batch, parseErrors: [{ row: 9, candidateId: "x", message: "roto" }] });
    expect(first.mode).toBe("inline");
    const v1 = (await rt.repo.view(first.runId))!;
    expect(v1).toMatchObject({ status: "SUCCEEDED", submitted: batch.length, valid: batch.length, policyVersion: "evolvix-portfolio-2026.12", delta: null });
    expect(v1.parseErrors).toEqual([{ row: 9, candidateId: "x", message: "roto" }]);
    expect(v1.result!.entries).toHaveLength(batch.length);
    expect(v1.finalists).toBe(v1.result!.stats.finalists);

    // round 2: same candidates, compared with round 1 (nothing changed → no moves)
    const second = await rt.newRound(first.runId, "test");
    const v2 = (await rt.repo.view(second.runId))!;
    expect(v2.name).toBe(`Lote ${tag} · ronda 2`);
    expect(v2.previous!.id).toBe(first.runId);
    expect(v2.delta!.added).toEqual([]);
    expect(v2.delta!.removed).toEqual([]);
    expect(v2.delta!.moved.every((m) => m.delta === 0 && m.scoreDelta === 0 && m.verdict === m.prevVerdict)).toBe(true);
    expect(v2.result!.inputHash).toBe(v1.result!.inputHash);

    // promote the top finalist: niche «Lote · …», product and an auditable evaluation triggered by the run
    const top = v1.result!.entries.find((e) => e.finalist)!;
    const p = await rt.promote(first.runId, top.candidateId);
    const ev = await db!.gatekeeperEvaluation.findUnique({ where: { id: p.evaluationId }, select: { triggeredBy: true, totalScore: true, inputHash: true } });
    expect(ev!.triggeredBy).toBe(`portfolio:${first.runId}`);
    expect(ev!.inputHash).toBe(top.inputHash);
    expect((await db!.researchProject.findUnique({ where: { id: p.projectId } }))!.name).toBe(`Lote · Lote ${tag}`);
    // promoting it again reuses the niche and the product
    const again = await rt.promote(first.runId, top.candidateId);
    expect([again.projectId, again.productId]).toEqual([p.projectId, p.productId]);
    await expect(rt.promote(first.runId, `${tag}-no-existe`)).rejects.toThrow(/no encontrado/);

    // a knocked-out candidate is stored with the round that stopped it
    const knocked = await rt.start({ name: `Fan ${tag}`, source: "CSV", trigger: "test", candidates: [{ ...NECK_FAN, id: `${tag}-fan` }] });
    expect((await rt.repo.view(knocked.runId))!.result!.entries[0]!.eliminatedIn).toBe("HARD_FILTER");
  });

  // the watch evaluates the whole pipeline of the shared test database, which grows with every run: generous timeout
  it("F8: vigilancia semanal del pipeline bajo estrés (ronda del pipeline, comparación con la anterior, alertas propias)", async () => {
    const at = new Date("2026-12-07T07:41:00.000Z");
    const rt = createOpsRuntime({ db: db!, env: {}, clock: () => at });
    const w1 = await rt.ops.portfolioWatch("test");
    expect(w1.status).toBe("SUCCEEDED");
    expect(w1.portfolioRunId).not.toBeNull();
    const run1 = await db!.portfolioRun.findUnique({ where: { id: w1.portfolioRunId! }, select: { trigger: true, source: true, candidates: true } });
    expect(run1).toMatchObject({ trigger: "watch:test", source: "PIPELINE" });
    // in a pipeline round the candidate id is the product id
    const ids = (run1!.candidates as Array<{ id: string }>).map((c) => c.id);
    expect(await db!.product.count({ where: { id: { in: ids } } })).toBe(ids.length);

    // same pipeline a moment later: compared with round 1, no event alert (only states can repeat)
    const w2 = await rt.ops.portfolioWatch("test");
    expect(w2.previousRunId).toBe(w1.portfolioRunId);
    expect(w2.alerts.every((a) => a.kind === "CUSHION_THIN")).toBe(true);
    expect(w2.alertsCreated).toBe(0);
    const runs = await db!.opsRun.findMany({ where: { id: { in: [w1.runId, w2.runId] } }, select: { kind: true, status: true } });
    expect(runs.map((r) => `${r.kind}:${r.status}`)).toEqual(["PORTFOLIO_WATCH:SUCCEEDED", "PORTFOLIO_WATCH:SUCCEEDED"]);
    // its stateful alerts point at the round that found them
    const thin = await db!.alert.findFirst({ where: { kind: "CUSHION_THIN", opsRunId: w2.runId } });
    if (thin) expect((thin.data as { portfolioRunId: string }).portfolioRunId).toBe(w2.portfolioRunId);
  }, 30_000);

  it("F9: agentes en la cola (en cola → reclamada una vez → informe; barrido de colgadas; reintento; Jarvis delega por la cola)", async () => {
    const result = evaluateCandidate(SILICONE_CONTAINERS, { evaluatedAt: "2026-12-07T00:00:00Z" });
    const saved = await repos.evaluations.save({ input: SILICONE_CONTAINERS, result, projectId });
    // no Redis: the web runner executes detached in its process; the caller only reads the database
    const agents = createAgentRuntime({ db: db!, env: {}, runner: "web" });
    expect(agents.mode).toBe("inline");
    const { runId, mode } = await agents.enqueue({ agent: "CFO", objective: "Escandallo para Amazon US", evaluationId: saved.id });
    expect(mode).toBe("inline");
    const { rows, timedOut } = await agents.wait([runId], { timeoutMs: 20_000, pollMs: 50 });
    expect(timedOut).toBe(false);
    expect(rows[0]).toMatchObject({ id: runId, agent: "CFO", status: "SUCCEEDED", evaluationId: saved.id });
    expect(rows[0]!.messages.length).toBeGreaterThan(2);
    const row = await db!.agentRun.findUniqueOrThrow({ where: { id: runId } });
    expect(row).toMatchObject({ mode: "SANDBOX", productId: saved.productId, projectId });
    expect((row.input as { brief?: string }).brief).toBeTruthy(); // the runtime's own input replaced the placeholder
    // executed at most once
    expect(await agents.execute(runId)).toMatchObject({ skipped: true, status: "SUCCEEDED" });

    // two workers race for the same queued run: one executes, the other skips
    const cli = createAgentRuntime({ db: db!, env: {}, runner: "cli" });
    const q = await cli.enqueue({ agent: "COMPLIANCE", objective: "Requisitos US y UE", evaluationId: saved.id });
    expect(q.mode).toBe("created");
    const race = await Promise.all([cli.execute(q.runId), cli.execute(q.runId)]);
    expect(race.filter((r) => r.skipped).length).toBe(1);
    expect(race.find((r) => !r.skipped)!.status).toBe("SUCCEEDED");
    expect(await db!.agentMessage.count({ where: { runId: q.runId, role: "user" } })).toBe(1);

    // a run nobody took for longer than the policy allows is swept as FAILED, and can be retried
    const later = new Date(Date.now() + (OPS_POLICY.agents.staleQueuedMinutes + 1) * 60_000);
    const stale = await cli.enqueue({ agent: "HUNTER", objective: "Competencia del top 10", evaluationId: saved.id });
    const sweeper = createAgentRuntime({ db: db!, env: {}, runner: "worker", clock: () => later });
    const swept = await sweeper.sweepStale();
    expect(swept.queued).toBeGreaterThanOrEqual(1);
    const failed = await db!.agentRun.findUniqueOrThrow({ where: { id: stale.runId } });
    expect(failed.status).toBe("FAILED");
    expect(failed.error).toMatch(/ningún worker/);
    expect(await cli.execute(stale.runId)).toMatchObject({ skipped: true, status: "FAILED" });
    const again = await cli.retry(stale.runId);
    expect(again.runId).not.toBe(stale.runId);
    expect(await cli.execute(again.runId)).toMatchObject({ status: "SUCCEEDED" });
    await expect(cli.retry(q.runId.replace(/.$/, "#"))).rejects.toThrow(/no se puede reintentar/);

    // Jarvis delegating through the dispatch port: child runs of the turn, progress streamed from the database
    let t = 0;
    const clock = () => new Date(Date.UTC(2026, 11, 7, 9, 0, 0, t++));
    const memory = new JarvisMemory(new HashingEmbedder(), repos.memory);
    const core = new JarvisCore({ llm: new SandboxJarvisLlm(), agentLlm: new SandboxProvider(), store: repos.agentRuns, data: repos.jarvisData, memory, clock, agentDispatch: agents.jarvisDispatch });
    const events: JarvisEvent[] = [];
    const turn = await core.ask({ message: "¿Pasa nuestros 12 filtros? Prepárame el escandallo", conversationId: `conv_q_${saved.id}`, focusEvaluationId: saved.id }, (e) => events.push(e));
    expect(turn.status).toBe("SUCCEEDED");
    expect(turn.delegated.map((d) => [d.agent, d.status])).toEqual([["HUNTER", "SUCCEEDED"], ["SOURCING", "SUCCEEDED"], ["CFO", "SUCCEEDED"]]);
    expect(turn.delegated.find((d) => d.agent === "HUNTER")!.consultations.map((c) => c.agent)).toEqual(["COMPLIANCE"]);
    const children = await db!.agentRun.findMany({ where: { parentRunId: turn.runId }, select: { agent: true, status: true } });
    expect(children.map((c) => c.agent).sort()).toEqual(["CFO", "HUNTER", "SOURCING"]);
    expect(events.filter((e) => e.type === "agent.started")).toHaveLength(3);
    expect(events.filter((e) => e.type === "agent.finished")).toHaveLength(3);
    expect(events.filter((e) => e.type === "agent.tool").length).toBeGreaterThan(5);
    expect(turn.proposals[0]).toMatchObject({ evaluationId: saved.id });
  }, 60_000);

  it.skipIf(!process.env.TEST_REDIS_URL)("F9: con Redis la web encola en «agents» y el worker ejecuta la ejecución", async () => {
    const redis = process.env.TEST_REDIS_URL!;
    const policy = { ...OPS_POLICY, queue: { ...OPS_POLICY.queue, prefix: `evolvix-test-agents-${process.pid}` } };
    const result = evaluateCandidate(SILICONE_CONTAINERS, { evaluatedAt: "2026-12-07T00:00:00Z" });
    const saved = await repos.evaluations.save({ input: SILICONE_CONTAINERS, result, projectId });
    const web = createAgentRuntime({ db: db!, env: { REDIS_URL: redis }, runner: "web", policy });
    expect(web.mode).toBe("queued");
    const { runId, mode } = await web.enqueue({ agent: "LISTING", objective: "Borrador de listing para Amazon US", evaluationId: saved.id });
    expect(mode).toBe("queued");
    expect((await db!.agentRun.findUniqueOrThrow({ where: { id: runId } })).status).toBe("QUEUED");
    const workerSide = createAgentRuntime({ db: db!, env: {}, runner: "worker", policy });
    const worker = startAgentWorker(redis, (id) => workerSide.execute(id), policy, () => {});
    try {
      const { rows, timedOut } = await web.wait([runId], { timeoutMs: 20_000, pollMs: 50 });
      expect(timedOut).toBe(false);
      expect(rows[0]!.status).toBe("SUCCEEDED");
    } finally {
      await worker.close();
      const q = agentQueue(redis, policy);
      await q.obliterate({ force: true });
      await q.close();
    }
  }, 30_000);

  it("F10: Conexiones (estado por nombres de variable, comprobación persistida, Helium 10 real, contratos incumplidos)", async () => {
    const at = new Date("2026-12-08T09:00:00.000Z");
    const transport = async () => ({ status: 200, headers: {}, body: JSON.stringify({ access_token: "Atza|x", expires_in: 3600 }) });
    const env = { EVOLVIX_MODE: "SANDBOX", SPAPI_LWA_CLIENT_ID: "id", SPAPI_LWA_CLIENT_SECRET: "secret-xyz", SPAPI_REFRESH_TOKEN_NA: "refresh-xyz" };
    const rt = createConnectionsRuntime({ db: db!, env, clock: () => at, transport, now: () => 0 });
    const r = await rt.probe("AMAZON_NA", "manual:CEO");
    expect(r).toMatchObject({ ok: true, mode: "SANDBOX" });
    const all = await rt.probeAll("cli");
    expect(all.find((x) => x.key === "WALMART")).toMatchObject({ ok: null });

    // a swarm source that broke its data contract shows up in the room (leftovers of earlier runs removed first:
    // the room lists the latest 20 and they all share this instant)
    await db!.swarmMission.deleteMany({ where: { query: "test", niche: "test", policyVersion: "p" } });
    const mission = await db!.swarmMission.create({ data: { query: "test", niche: "test", keywords: ["pet brush"], markets: ["US"], plan: {}, policyVersion: "p", status: "PARTIAL", createdAt: new Date("2020-01-01T00:00:00Z") } });
    await db!.swarmTask.create({ data: { missionId: mission.id, agentKey: "SCOUT_TIKTOK", level: 1, status: "FAILED", message: "Contrato de datos incumplido · TikTok Shop (scraper): «precio» solo en 0/12 items", finishedAt: at } });

    const o = await rt.overview();
    expect(o.mode).toBe("SANDBOX");
    expect(o.connections.find((c) => c.key === "AMAZON_NA")).toMatchObject({ state: "READY", live: false });
    expect(o.lastCheck.AMAZON_NA).toMatchObject({ ok: true, mode: "SANDBOX" });
    expect(o.lastCheck.WALMART).toBeUndefined(); // unconfigured: not checked, nothing stored
    expect(o.helium10.real).toBeGreaterThan(0); // the «Contenedores silicona» niche of this suite has real uploads
    expect(o.violations.some((v) => v.missionId === mission.id && v.agentKey === "SCOUT_TIKTOK")).toBe(true);
    const stored = await db!.connectionCheck.findMany({ where: { checkedAt: at } });
    expect(JSON.stringify(stored)).not.toMatch(/secret-xyz|refresh-xyz/);
    await db!.swarmMission.delete({ where: { id: mission.id } });
  });

  it("F12: comprobación de arranque (muestra real de cada fuente, persistida sin valores, Helium 10 de nichos reales)", async () => {
    const at = new Date("2026-12-08T10:00:00.000Z");
    await db!.readinessCheck.deleteMany({ where: { checkedAt: at } }); // earlier runs of this suite on the shared test DB
    const rt = createConnectionsRuntime({ db: db!, env: { EVOLVIX_MODE: "SANDBOX", EVOLVIX_SANDBOX_LATENCY: "off", EVOLVIX_READINESS_ASIN: "B0C7K2M4QX" }, clock: () => at, now: () => 0 });
    const all = await rt.checkAllReadiness("cli");
    const by = Object.fromEntries(all.map((r) => [r.key, r]));
    for (const k of ["AMAZON_NA", "AMAZON_EU", "TIKTOK_SHOP", "WALMART", "AMAZON_ADS", "APIFY", "META_ADS", "BRIGHTDATA"]) {
      expect(by[k]!.status, `${k}: ${by[k]!.summary}`).toBe("READY");
      expect(by[k]!.production).toBe(false); // SANDBOX never verifies production
    }
    // the «Contenedores silicona» niche of this suite has real uploads; Xray decides
    expect(["READY", "MISMATCH"]).toContain(by.HELIUM10!.status);
    expect(by.AMAZON_NA!.sample).toBe("B0C7K2M4QX en AMAZON_US");

    const o = await rt.readiness();
    expect([o.verified, o.total]).toEqual([0, 9]);
    expect(o.last.TIKTOK_SHOP).toMatchObject({ status: "READY", mode: "SANDBOX" });
    expect(o.last.TIKTOK_SHOP!.observedFields).toContain("referral_fee_amount");
    const stored = await db!.readinessCheck.findMany({ where: { checkedAt: at } });
    expect(stored).toHaveLength(9);
    // names and findings only: no prices or titles from the sample
    expect(JSON.stringify(stored.map((r) => r.observedFields))).not.toMatch(/Collapsible|\d+\.\d+/);

    // F12·E2: an anonymised capture of the check replays to the same verdict (what the Etapa 2 adjusts the mapping with)
    const captured = await rt.checkReadiness("TIKTOK_SHOP", "cli", undefined, { capture: true });
    expect(captured.capture && "recordings" in captured.capture).toBe(true);
    const recordings = (captured.capture as { recordings: Array<{ host: string }> }).recordings;
    expect(recordings.every((r) => r.host.includes("tiktok"))).toBe(true);
    const replayed = await rt.checkReadiness("TIKTOK_SHOP", "cli", undefined, { replay: { label: "prueba", recordings: recordings as never } });
    expect(replayed.status).toBe("READY");
    expect(replayed.summary).toMatch(/^Captura anonimizada prueba/);
    expect(replayed.observedFields).toEqual(captured.observedFields);
  }, 30_000);

  it("F12: puesta en marcha (servidor migrado, LIVE sin contraseña bloquea, ruta al primer nicho real)", async () => {
    const live = createGoLiveRuntime({ db: db!, env: { EVOLVIX_MODE: "LIVE", REDIS_URL: "redis://cfg", EVOLVIX_ACCESS_PASSWORD: "corta" }, pingRedis: async () => ({ reachable: true }) });
    const pre = await live.preflight();
    expect(pre.checks.find((c) => c.key === "migrations")).toMatchObject({ level: "OK" });
    expect(pre.checks.find((c) => c.key === "pgvector")).toMatchObject({ level: "OK" });
    expect(pre.checks.find((c) => c.key === "access")).toMatchObject({ level: "BLOCK" });
    expect(JSON.stringify(pre)).not.toContain("corta");
    const sandbox = createGoLiveRuntime({ db: db!, env: { EVOLVIX_MODE: "SANDBOX" } });
    const plan = await sandbox.plan();
    expect(plan.preflight.ok).toBe(true);
    expect(plan.steps).toHaveLength(9);
    // this suite's «Contenedores silicona» is a real-looking niche with an Xray and evaluations
    expect(plan.steps.find((s) => s.key === "niche")!.state).toBe("DONE");
    expect(plan.steps.find((s) => s.key === "evaluation")!.state).toBe("DONE");
    expect(plan.steps.find((s) => s.key === "live")!.state).toBe("NEXT");
    // without the migrations folder next to the code only failed migrations can be detected (no false block)
    const behind = await createGoLiveRuntime({ db: db!, env: { EVOLVIX_MODE: "SANDBOX" }, migrationsDir: null }).preflight();
    expect(behind.ok).toBe(true);
  }, 30_000);

  it("F10·E2: aprendizaje (lanzamientos reales, calibración con sombra sobre el pipeline, decisión del CEO, política en vigor)", async () => {
    const at = new Date("2026-12-07T12:00:00.000Z");
    const rt = createLearningRuntime({ db: db!, env: { EVOLVIX_MODE: "SANDBOX" }, clock: () => at });
    const before = await db!.policyActivation.findMany({ select: { id: true } });
    try {
      const fx = readSandboxLaunchFixtures();
      expect((await rt.loadSandbox(fx.bulk, fx.launches)).saved).toBe(24);

      // a pipeline product of this suite: the result is tied to the evaluation the decision used
      const product = await db!.product.findFirst({ where: { projectId, evaluations: { some: {} } }, select: { id: true, name: true, primaryMarketplace: true } });
      const outcome = { marketplace: product!.primaryMarketplace, launchedAt: "2026-12-07T00:00:00.000Z", observedDays: 30, unitsSold: 150, avgSellingPrice: 19.5, netMargin: 0.28, tacos: 0.12 };
      const saved = await rt.record({ product: product!.id, outcome, source: "MANUAL" });
      const row = await db!.launchOutcome.findUnique({ where: { id: saved.id } });
      expect(row).toMatchObject({ productId: product!.id, candidateId: product!.id, source: "MANUAL" });
      expect(row!.evaluationId).not.toBeNull();
      const csv = await rt.importCsv(`product,marketplace,launched_at,observed_days,units_sold,avg_price,net_margin,tacos\n${product!.id},${product!.primaryMarketplace},2026-12-07,31,160,19.5,0.28,0.12\nNo existe,AMAZON_US,2026-12-01,31,10,9,0.1,0.1\n`);
      expect(csv.saved).toBe(1);
      expect(csv.errors).toEqual([expect.objectContaining({ row: 3, message: expect.stringMatching(/No hay ningún producto «No existe»/) })]);
      expect(await db!.launchOutcome.count({ where: { candidateId: product!.id } })).toBe(1); // newer figures replace the old ones

      // the first calibration runs from the code policy and leaves a proposal for the CEO
      await db!.policyActivation.create({ data: { version: "evolvix-2026.12", baseVersion: "evolvix-2026.12", policy: {}, note: "test: política del código", activatedAt: new Date(at.getTime() - 1000) } });
      const first = await rt.calibrate("test");
      const second = await rt.calibrate("test");
      expect(second.status).toBe("PROPOSED");
      expect((await db!.calibrationRun.findUnique({ where: { id: first.runId } }))!.status).toBe("SUPERSEDED");
      const proposal = second.result.proposal!;
      expect(proposal.version).toMatch(/^evolvix-2026\.12-cal\./);
      const o = await rt.overview();
      expect(o.latest!.id).toBe(second.runId);
      expect(o.latest!.shadow!.total).toBeGreaterThan(0);
      expect(o.active.source).toBe("BUILTIN");

      // the CEO accepts: the proposal becomes the policy in force; deciding twice is refused
      expect(await rt.decide(second.runId, "ACCEPT", "test")).toMatchObject({ status: "ACCEPTED", version: proposal.version });
      await expect(rt.decide(second.runId, "REJECT", "")).rejects.toThrow(/ya no está pendiente/);
      const active = await activeGatekeeperPolicy(db!);
      expect(active).toMatchObject({ source: "CALIBRATED", calibrationRunId: second.runId });
      expect(active.policy.version).toBe(proposal.version);
      // new evaluations use it (bulk promotion of a finalist evaluates with the policy in force)
      const pr = createPortfolioRuntime({ db: db!, clock: () => at, runner: "cli" });
      const { runId } = await pr.start({ name: "test aprendizaje", source: "CSV", trigger: "test", candidates: [SILICONE_CONTAINERS] });
      const promoted = await pr.promote(runId, SILICONE_CONTAINERS.id);
      const ev = await db!.gatekeeperEvaluation.findUnique({ where: { id: promoted.evaluationId }, select: { policyVersion: true } });
      expect(ev!.policyVersion).toBe(proposal.version);
      expect((await db!.portfolioRun.findUnique({ where: { id: runId }, select: { gatekeeperPolicyVersion: true } }))!.gatekeeperPolicyVersion).toBe(proposal.version);

      // a version calibrated on an older code policy no longer applies
      await db!.policyActivation.create({ data: { version: "evolvix-2025.01-cal.abcdef12", baseVersion: "evolvix-2025.01", policy: {}, note: "test", activatedAt: new Date(at.getTime() + 1000) } });
      const stale = await activeGatekeeperPolicy(db!);
      expect(stale.source).toBe("BUILTIN");
      expect(stale.stale!.reason).toMatch(/vuelve a calibrar/);

      await createLearningRuntime({ db: db!, clock: () => new Date(at.getTime() + 2000) }).revert("test");
      expect((await activeGatekeeperPolicy(db!)).policy.version).toBe("evolvix-2026.12");
    } finally {
      // leave the policy in force as it was for the rest of the suite (and the next runs)
      await db!.policyActivation.deleteMany({ where: { id: { notIn: before.map((b) => b.id) } } });
    }
  }, 30_000);

  it("F11: ventas reales sin teclear (seguimiento, lectura semanal, TACoS del CEO, resultado y calibración si cambia)", async () => {
    const at = new Date("2026-12-07T12:00:00.000Z");
    const env = { EVOLVIX_MODE: "SANDBOX" };
    const rt = createLearningRuntime({ db: db!, env, clock: () => at });
    const product = await db!.product.findFirst({ where: { projectId, evaluations: { some: {} } }, select: { id: true, name: true } });
    const before = await db!.policyActivation.findMany({ select: { id: true } });
    let trackingId = "";
    try {
      await expect(rt.track({ product: product!.id, marketplace: "WALMART_US", launchedAt: new Date("2026-09-01") })).rejects.toThrow(/solo existe para Amazon y TikTok/);
      await expect(rt.track({ product: product!.id, marketplace: "AMAZON_US", launchedAt: new Date("2027-01-01") })).rejects.toThrow(/futura/);
      const t = await rt.track({ product: product!.id, marketplace: "AMAZON_US", launchedAt: new Date("2026-09-01T00:00:00.000Z"), externalId: "B0C7K2M4QX" });
      trackingId = t.id;

      const ops = createOpsRuntime({ db: db!, env, clock: () => at });
      const s = await ops.ops.launchSales("test");
      const mine = s.readings.find((r) => r.trackingId === trackingId)!;
      expect(mine).toMatchObject({ status: "READY", units: 1164, observedDays: 97 });
      const run = await db!.opsRun.findUnique({ where: { id: s.runId } });
      expect(run).toMatchObject({ kind: "LAUNCH_SALES" });
      const reading = await db!.salesReading.findUnique({ where: { id: mine.readingId } });
      expect(reading).toMatchObject({ status: "READY", mode: "SANDBOX", source: "SP_API_SALES", avgSellingPrice: 22.49, opsRunId: s.runId, confirmedAt: null });

      // F11·E2: Amazon Ads (SANDBOX) gives ACOS and a suggested TACoS, stored with the reading — not registered by itself
      const stored = reading!.payload as unknown as { advertising: { status: string; acos: number; tacos: number }; suggestedTacos: number };
      expect(stored.advertising).toMatchObject({ status: "READ" });
      expect(stored.suggestedTacos).toBeGreaterThan(0);
      expect(stored.suggestedTacos).toBe(stored.advertising.tacos);
      expect(reading!.tacos).toBeNull();

      // mejora 6 · FBA stock (SANDBOX: 480 + 240 inbound) through the reorder point of the evaluation's lead time
      const inv = (reading!.payload as unknown as { inventory: { status: string; stock: { available: number }; suggestedOrder: { units: number } | null } }).inventory;
      expect(inv.stock.available).toBe(720);
      expect(mine.stock?.status).toBe(inv.status);
      if (inv.status === "REORDER_NOW" || inv.status === "STOCKOUT_RISK") {
        expect(inv.suggestedOrder!.units).toBeGreaterThan(0);
        const inbox = await createAutopilotRuntime({ db: db!, env, clock: () => at }).inbox();
        expect(inbox.find((i) => i.key === `reorder:${trackingId}`)).toMatchObject({ kind: "REORDER", href: "/aprendizaje" });
        expect(await db!.alert.count({ where: { key: `INVENTORY:${inv.status}:${trackingId}`, status: { not: "RESOLVED" } } })).toBe(1);
      }

      // the CEO is reminded (Jarvis's data port) until the TACoS is confirmed
      const repos2 = createRepos(db!);
      const notice = (await repos2.jarvisData.learningNotice()).awaitingTacos.find((x) => x.readingId === mine.readingId);
      expect(notice?.suggestedTacos).toBe(stored.suggestedTacos);
      await expect(rt.confirmReading(mine.readingId, { tacos: -0.1 })).rejects.toThrow(/no válidos/);
      const c = await rt.confirmReading(mine.readingId, { tacos: 0.11, rating: 4.5 });
      const outcome = await db!.launchOutcome.findUnique({ where: { id: c.outcomeId } });
      expect(outcome).toMatchObject({ source: "SALES_API", productId: product!.id, unitsSold: 1164, avgSellingPrice: 22.49, tacos: 0.11, rating: 4.5, observedDays: 97, landedCostPerUnit: null });
      expect(outcome!.netMargin).toBeCloseTo(reading!.netMargin!, 10);
      // the ACOS read from Amazon Ads goes with the result; the TACoS is the one the CEO confirmed
      expect(outcome!.acos).toBeCloseTo(stored.advertising.acos, 10);
      await expect(rt.confirmReading(mine.readingId, { tacos: 0.11 })).rejects.toThrow(/ya está confirmada/);
      expect((await repos2.jarvisData.learningNotice()).awaitingTacos.map((x) => x.readingId)).not.toContain(mine.readingId);

      // the confirmed result changed the launches → the next run recalibrates; with nothing new it does not
      await db!.policyActivation.create({ data: { version: "evolvix-2026.12", baseVersion: "evolvix-2026.12", policy: {}, note: "test: política del código", activatedAt: new Date(at.getTime() - 1000) } });
      const s2 = await ops.ops.launchSales("test");
      expect(s2.calibration).not.toBeNull();
      const s3 = await ops.ops.launchSales("test");
      expect(s3.calibration).toBeNull();
      const ov = await rt.salesOverview();
      const row = ov.find((x) => x.id === trackingId)!;
      expect(row).toMatchObject({ awaitingTacos: true, confirmed: { id: mine.readingId, tacos: 0.11 } });
    } finally {
      if (trackingId) {
        await db!.alert.deleteMany({ where: { key: { startsWith: "INVENTORY:" }, data: { path: ["trackingId"], equals: trackingId } } });
        await db!.launchTracking.delete({ where: { id: trackingId } });
      }
      await db!.policyActivation.deleteMany({ where: { id: { notIn: before.map((b) => b.id) } } });
    }
  }, 30_000);
  it("F14 · the improvement auditor turns repeated agent failures into a backlog item that resolves itself", async () => {
    // a clock far ahead: only the rows this test creates fall inside the 14-day window
    const at = new Date("2031-03-10T10:00:00.000Z");
    const rt = createImprovementRuntime({ db: db!, env: { EVOLVIX_MODE: "SANDBOX" }, clock: () => at });
    const ids: string[] = [];
    try {
      for (const [i, status] of (["FAILED", "FAILED", "FAILED", "SUCCEEDED"] as const).entries()) {
        const r = await db!.agentRun.create({ data: { agent: "MEDIA_BUYER", status, task: "f14", input: {}, error: status === "FAILED" ? "Tool ppc_plan: CPC ausente\nstack" : null, startedAt: new Date(at.getTime() - (i + 1) * 3_600_000) } });
        ids.push(r.id);
      }
      const first = await rt.audit("test");
      const item = first.findings.find((f) => f.key === "agent-failures:MEDIA_BUYER");
      expect(item).toMatchObject({ kind: "CODE", severity: "HIGH", evidence: { failed: 3, runs: 4, rate: 0.75, topError: "Tool ppc_plan: CPC ausente" } });
      const row = await db!.improvementFinding.findUniqueOrThrow({ where: { key: "agent-failures:MEDIA_BUYER" } });
      expect(row.status).toBe("OPEN");
      expect(await rt.notice()).toBeGreaterThan(0);

      // the CEO dismisses it: a new audit keeps the dismissal while the condition lasts
      await rt.decide(row.id, "DISMISS", "lo revisamos el mes que viene");
      await rt.audit("test");
      expect((await db!.improvementFinding.findUniqueOrThrow({ where: { id: row.id } })).status).toBe("DISMISSED");

      // the cause disappears → resolved on the next audit; it cannot be decided any more
      await db!.agentRun.deleteMany({ where: { id: { in: ids } } });
      const second = await rt.audit("test");
      expect(second.findings.some((f) => f.key === "agent-failures:MEDIA_BUYER")).toBe(false);
      expect((await db!.improvementFinding.findUniqueOrThrow({ where: { id: row.id } })).status).toBe("RESOLVED");
      await expect(rt.decide(row.id, "ACCEPT")).rejects.toThrow(/resolvió/);
      const ov = await rt.overview();
      expect(ov.lastRun).toMatchObject({ status: "SUCCEEDED", trigger: "test" });
    } finally {
      await db!.agentRun.deleteMany({ where: { id: { in: ids } } });
      await db!.improvementFinding.deleteMany({ where: { key: "agent-failures:MEDIA_BUYER" } });
    }
  }, 30_000);

  it("Mejora 9 · latido del worker: caída avisada una vez desde fuera del worker y recuperación", async () => {
    let now = new Date("2030-07-01T10:00:00.000Z");
    const sent: string[] = [];
    const notifier = { channel: "test", notify: async (items: Array<{ title: string }>) => { sent.push(...items.map((i) => i.title)); return { channel: "test", delivered: true, detail: "ok" }; } };
    const hb = createHeartbeatRuntime({ db: db!, env: { REDIS_URL: "redis://x" }, clock: () => now, notifier });
    await db!.workerHeartbeat.deleteMany({});
    try {
      expect((await hb.health()).status).toBe("NEVER");
      await hb.beat(new Date("2030-07-01T09:00:00.000Z"));
      expect(await hb.check()).toMatchObject({ status: "OK", uptimeSeconds: 3600, delivered: null });
      now = new Date("2030-07-01T10:15:00.000Z"); // 15 min without a beat
      expect(await hb.check()).toMatchObject({ status: "DOWN", notify: "DOWN", delivered: "ok" });
      expect((await hb.check()).delivered).toBeNull(); // deduplicated
      await hb.beat(new Date("2030-07-01T10:14:00.000Z")); // restarted
      expect(await hb.check()).toMatchObject({ status: "OK", notify: "RECOVERED" });
      expect((await hb.check()).notify).toBeNull();
      expect(sent).toEqual(["Worker de Evolvix caído", "Worker de Evolvix recuperado"]);
      // without Redis there is no worker to expect
      expect((await createHeartbeatRuntime({ db: db!, env: {}, clock: () => new Date("2031-01-01T00:00:00Z") }).health()).status).toBe("NOT_EXPECTED");
    } finally {
      await db!.workerHeartbeat.deleteMany({});
    }
  });

  it("Mejora 8 · gasto del día: solo LIVE desde la medianoche de Madrid, topes y bloqueo del piloto", async () => {
    // 2030-08-10 00:30 Madrid (CEST) = 2030-08-09 22:30 UTC; a LIVE run at 23:00 Madrid the day before does not count
    const now = new Date("2030-08-10T10:00:00.000Z");
    expect(startOfLocalDay(now, "Europe/Madrid").toISOString()).toBe("2030-08-09T22:00:00.000Z");
    const ids: string[] = [];
    try {
      for (const [at, mode, tin, tout] of [["2030-08-09T22:30:00Z", "LIVE", 600_000, 100_000], ["2030-08-10T09:00:00Z", "LIVE", 200_000, 50_000], ["2030-08-09T21:00:00Z", "LIVE", 9_000_000, 0], ["2030-08-10T09:30:00Z", "SANDBOX", 9_000_000, 0]] as const) {
        ids.push((await db!.agentRun.create({ data: { agent: "CFO", task: "spend test", input: {}, mode, status: "SUCCEEDED", tokensIn: tin, tokensOut: tout, startedAt: new Date(at) } })).id);
      }
      const live = createSpendRuntime({ db: db!, env: { EVOLVIX_MODE: "LIVE", EVOLVIX_DAILY_CAP_LLM_TOKENS: "1000000" }, clock: () => now });
      const s = await live.today();
      expect(s).toMatchObject({ date: "2030-08-10", mode: "LIVE", llm: { used: 950_000, runs: 2, state: "WARN" }, blocked: { llm: false } });
      const tight = await createSpendRuntime({ db: db!, env: { EVOLVIX_MODE: "LIVE", EVOLVIX_DAILY_CAP_LLM_TOKENS: "900000" }, clock: () => now }).today();
      expect(tight.blocked.llm).toBe(true);
    } finally {
      await db!.agentRun.deleteMany({ where: { id: { in: ids } } });
    }
  });

  it("Mejora 5 · vigilancia de competidores: dos exports de Xray del nicho → alertas de evento por producto activo, sin duplicar", async () => {
    const at = new Date("2030-11-01T08:00:00.000Z");
    const niche = await repos.projects.create({ name: "Vigilancia de competidores (test)", marketplace: "AMAZON_US" });
    const rt = createCompetitorWatchRuntime({ db: db!, env: {}, clock: () => at });
    let productId = "";
    try {
      const result = evaluateCandidate(SILICONE_CONTAINERS, { evaluatedAt: at });
      productId = (await repos.evaluations.save({ input: { ...SILICONE_CONTAINERS, id: "competitor-watch-test" }, result, projectId: niche.id, triggeredBy: "test" })).productId;
      await repos.imports.saveParsed(niche.id, parseHelium10(readSandboxFixture("xray-silicone-containers.csv"), { fileName: "xray-1.csv", expected: "XRAY" }));
      const first = await rt.run(niche.id, "test");
      expect(first).toMatchObject({ snapshots: 1, alerts: 0 });
      expect(first.note).toMatch(/Primer Xray/);
      await repos.imports.saveParsed(niche.id, parseHelium10(readSandboxFixture("xray-silicone-containers-2.csv"), { fileName: "xray-2.csv", expected: "XRAY" }));
      const second = await rt.run(niche.id, "test");
      expect(second).toMatchObject({ snapshots: 2, products: 1, alertsCreated: second.alerts });
      const alerts = await db!.alert.findMany({ where: { productId, kind: { startsWith: "COMPETITOR_" } } });
      const kinds = alerts.map((a) => `${a.kind}:${(a.data as { asin: string }).asin}`).sort();
      expect(kinds).toEqual(["COMPETITOR_BSR_JUMP:B0D2PQ7Z8A", "COMPETITOR_NEW_ENTRANT:B0F1N3W7QA", "COMPETITOR_PRICE_DROP:B0B1R8TQ2N", "COMPETITOR_REVIEW_SURGE:B0CJ4H9W2R"]);
      // same pair of exports again → the same keys, nothing new
      expect((await rt.run(niche.id, "test")).alertsCreated).toBe(0);
      const view = await rt.series(niche.id);
      expect(view.snapshots).toHaveLength(2);
      expect(view.series.find((x) => x.asin === "B0F1N3W7QA")).toMatchObject({ inTop: true });
      expect(view.series.find((x) => x.asin === "B0F1N3W7QA")!.points).toHaveLength(1);
    } finally {
      if (productId) {
        await db!.alert.deleteMany({ where: { productId, kind: { startsWith: "COMPETITOR_" } } });
        await db!.product.update({ where: { id: productId }, data: { stage: "ARCHIVED" } });
      }
    }
  });

  it("Mejora 4 · segunda fuente de demanda: curva del Xray del nicho + BSR de SP-API frente a Helium 10", async () => {
    const at = new Date("2030-10-01T08:00:00.000Z");
    const result = evaluateCandidate(SILICONE_CONTAINERS, { evaluatedAt: at });
    const saved = await repos.evaluations.save({ input: SILICONE_CONTAINERS, result, projectId, triggeredBy: "test" });
    const rt = createDemandRuntime({ db: db!, clock: () => at });
    try {
      // the niche's Xray is there (11 rows) but the listing has no SP-API BSR yet
      expect(await rt.forProduct(saved.productId)).toMatchObject({ status: "NO_BSR", marketplace: "AMAZON_US", estimated: true });
      const listing = await db!.marketListing.findFirstOrThrow({ where: { productId: saved.productId, marketplace: "AMAZON_US" } });
      await db!.marketSnapshot.create({ data: { listingId: listing.id, observedAt: new Date("2030-10-01T02:00:00.000Z"), source: "AMAZON_SPAPI", bsr: 4120 } });
      const d = (await rt.forProduct(saved.productId))!;
      expect(d).toMatchObject({ status: "CONSISTENT", bsr: 4120, helium10Units: SILICONE_CONTAINERS.signals.monthlyUnits, extrapolated: false });
      expect(d.curve).toMatchObject({ points: 11 });
      expect(d.curve!.r2).toBeGreaterThan(0.9);
      expect(d.estimatedUnits).toBeGreaterThan(500);
      expect(d.estimatedUnits).toBeLessThan(800);
      // far down the ranking: the estimate falls well below Helium 10 → divergent
      await db!.marketSnapshot.create({ data: { listingId: listing.id, observedAt: new Date("2030-10-01T07:00:00.000Z"), source: "AMAZON_SPAPI", bsr: 60000 } });
      expect((await rt.forProduct(saved.productId))!.status).toBe("DIVERGENT");
    } finally {
      await db!.product.update({ where: { id: saved.productId }, data: { stage: "ARCHIVED" } });
    }
  });

  it("Mejora 3 · minería de reseñas: competidores del Xray → reseñas (SANDBOX) → dataset → evaluación con M08, sin mover la etapa", async () => {
    const at = new Date("2030-09-01T08:00:00.000Z");
    const xrayAsins = ["B0C7K2M4QX", "B0B1R8TQ2N", "B0BXV5P1LM", "B0CJ4H9W2R", "B0D2PQ7Z8A", "B0NORECORD1"];
    const { reviews: _drop, ...rest } = SILICONE_CONTAINERS;
    const input = { ...rest, id: "mining-test", name: "Minería de reseñas (test)", signals: { ...rest.signals, competitors: rest.signals.competitors.map((c, i) => ({ ...c, asin: xrayAsins[i] })) } } as typeof SILICONE_CONTAINERS;
    const first = evaluateCandidate(input, { evaluatedAt: at });
    expect(first.metrics.find((m) => m.id === "M08_DIFFERENTIATION")?.dataComplete).toBe(false);
    const saved = await repos.evaluations.save({ input, result: first, triggeredBy: "test" });
    const productId = saved.productId;
    try {
      const rt = createReviewMiningRuntime({ db: db!, env: { EVOLVIX_MODE: "SANDBOX" }, clock: () => at });
      expect((await rt.candidates(500)).some((c) => c.productId === productId)).toBe(true);
      const stage = (await db!.product.findUniqueOrThrow({ where: { id: productId } })).stage;
      const r = await rt.mine(productId, "test");
      // top 5 by monthly revenue (61k, 38k, 27.4k, 22.5k, 18.8k): one has no recording → skipped with its reason, never invented
      expect(r).toMatchObject({ status: "EVALUATED", asins: ["B0C7K2M4QX", "B0B1R8TQ2N", "B0NORECORD1", "B0BXV5P1LM", "B0CJ4H9W2R"], fetched: 88 });
      expect(r.failures).toEqual([{ asin: "B0NORECORD1", error: expect.stringMatching(/sin grabación/) }]);
      expect(r.negatives).toBe(64); // 16 of 22 per batch are 1–3★
      expect(r.defects.map((d) => d.theme)).toContain("Fugas / cierre no hermético");
      const ev = await db!.gatekeeperEvaluation.findUniqueOrThrow({ where: { id: r.evaluationId! }, include: { metrics: true } });
      expect(ev.triggeredBy).toBe("reviews:test");
      expect(ev.metrics.find((m) => m.metricId === "M08_DIFFERENTIATION")?.dataComplete).toBe(true);
      expect((await db!.product.findUniqueOrThrow({ where: { id: productId } })).stage).toBe(stage);
      expect((await db!.productDataset.findUniqueOrThrow({ where: { id: r.datasetId! } })).rowCount).toBe(88);
      // the product now has review data: no longer a candidate
      expect((await rt.candidates(500)).some((c) => c.productId === productId)).toBe(false);
      // LIVE without the actor: never fetched, the reason is given
      const live = await createReviewMiningRuntime({ db: db!, env: { EVOLVIX_MODE: "LIVE", APIFY_TOKEN: "x" }, clock: () => at }).mine(productId, "test");
      expect(live).toMatchObject({ status: "FAILED", fetched: 0 });
      expect(live.detail).toMatch(/APIFY_AMAZON_REVIEWS_ACTOR/);
    } finally {
      // out of the active pipeline so the autopilot tests of the shared database never pick it up
      await db!.product.update({ where: { id: productId }, data: { stage: "ARCHIVED" } });
    }
  });

  it("F15 · piloto automático: pausa, ciclo completo (misión, re-evaluación, revisión de Jarvis con los agentes), informe y bandeja del CEO", async () => {
    // far ahead: every evaluation is old; only one action of each kind, so the shared test database stays bounded
    const at = new Date("2030-05-06T08:00:00.000Z"); // 10:00 in Madrid (before the F14 window of 2031) → the daily report goes out
    const env = { EVOLVIX_MODE: "SANDBOX", EVOLVIX_SANDBOX_LATENCY: "off" };
    const swarm = createSwarmRuntime({ db: db!, env, clock: () => at, runner: "cli" });
    const policy = { ...AUTOPILOT_POLICY, maxReevaluationsPerCycle: 1, maxReviewsPerCycle: 1 };
    const rt = createAutopilotRuntime({ db: db!, env, clock: () => at, runner: "cli", swarm, policy });
    // the cycle's mission is dated 2030: newer than every other test's, it would push them out of «latest missions»
    const ownMissions = { createdAt: { gte: at, lt: new Date(at.getTime() + 86_400_000) } };
    await db!.swarmMission.deleteMany({ where: ownMissions });
    await db!.autopilotCycle.deleteMany({});
    await db!.autopilotSetting.deleteMany({});
    // the Director's orders come from its latest plan: start without plans so the first cycle is the F15 one
    await db!.directorPlan.deleteMany({});
    await db!.winnersReport.deleteMany({ where: { reportDate: "2030-05-06" } });
    try {
      await rt.configure({ paused: true });
      const skipped = await rt.cycle("test");
      expect(skipped).toMatchObject({ status: "SKIPPED", cycleId: null });
      expect(await db!.autopilotCycle.count()).toBe(0);
      expect((await rt.overview()).tasks.find((t) => t.key === "autopilot")).toMatchObject({ paused: true });
      // F16 is tested below on the reviewed product only (the shared test database holds other tests' proposals)
      await rt.configure({ paused: false, delegated: false });

      const r = await rt.cycle("test");
      expect(r.plan.actions.map((a) => a.kind)).toEqual(["MISSION", "REEVALUATE", "WINNERS", "REVIEW"]);
      expect(r.results.every((x) => x.status === "SUCCEEDED")).toBe(true);
      const row = await db!.autopilotCycle.findUniqueOrThrow({ where: { id: r.cycleId! } });
      expect(row).toMatchObject({ status: "SUCCEEDED", missions: 1, reevaluations: 1, reviews: 1, failed: 0, reportDate: "2030-05-06" });

      // the mission ran the swarm on the first theme
      const mission = await db!.swarmMission.findUniqueOrThrow({ where: { id: r.results[0]!.missionId! } });
      expect(mission).toMatchObject({ query: AUTOPILOT_POLICY.defaultThemes[0], status: "SUCCEEDED" });

      // the re-evaluation is a new auditable evaluation that does not move the product
      const re = r.plan.actions[1]!;
      const ev = await db!.gatekeeperEvaluation.findUniqueOrThrow({ where: { id: r.results[1]!.evaluationId! }, include: { product: true } });
      expect(ev.triggeredBy).toBe(`autopilot:${r.cycleId}`);
      expect(ev.evaluatedAt.toISOString()).toBe(at.toISOString());
      expect(re.kind === "REEVALUATE" && ev.productId === re.productId).toBe(true);
      expect(AUTOPILOT_POLICY.activeStages).toContain(ev.product.stage);

      // F17 · the Analista Top 5 and the Arquitecto de marcas left today's report: at most 5 picks, each passing every gate
      const w = await db!.winnersReport.findUniqueOrThrow({ where: { reportDate: "2030-05-06" } });
      expect(w).toMatchObject({ trigger: `autopilot:${r.cycleId}`, mode: "SANDBOX", policyVersion: WINNERS_POLICY.version });
      const picks = (w.picks as unknown as TopPicksReport).picks;
      expect(picks.length).toBeLessThanOrEqual(5);
      expect(picks.every((p) => p.totalScore >= WINNERS_POLICY.gates.minScore && p.robustness >= WINNERS_POLICY.gates.minRobustness)).toBe(true);
      expect(new Set(picks.map((p) => p.name)).size).toBe(picks.length);
      expect(r.results[2]).toMatchObject({ kind: "WINNERS", status: "SUCCEEDED", detail: expect.stringMatching(/Top 5/) });
      expect(r.report!.lines.some((l) => l.startsWith("Top "))).toBe(true);
      expect((await createWinnersRuntime({ db: db!, env, clock: () => at }).today())?.reportDate).toBe("2030-05-06");

      // Jarvis reviewed one product with the six agents and left a proposal: nothing decided, the CEO's inbox has it
      const turn = await db!.agentRun.findUniqueOrThrow({ where: { id: r.results[3]!.runId! }, include: { children: true } });
      expect(turn.agent).toBe("JARVIS");
      expect(turn.children.map((c) => c.agent).sort()).toEqual(["CFO", "COMPLIANCE", "HUNTER", "LISTING", "MEDIA_BUYER", "SOURCING"]);
      const reviewed = r.plan.actions[3]!;
      expect(r.results[3]!.proposal).toMatch(/APPROVE|REJECT|HOLD/);
      const inbox = await rt.inbox();
      expect(reviewed.kind === "REVIEW" && inbox.some((i) => i.key === `product:${reviewed.evaluationId}`)).toBe(true);
      expect(await db!.decision.count({ where: { evaluationId: reviewed.kind === "REVIEW" ? reviewed.evaluationId : "" } })).toBe(0);
      expect(r.report!.lines[0]).toMatch(/1 misión/);

      // the next cycle: no second mission within 24 h, no second report the same day; the reviewed product is not reviewed again
      const again = await rt.cycle("test");
      // no second theme mission within 12 h; the Director (planned after the Top 5) orders its own, on its product's market
      expect(again.plan.actions.some((a) => a.kind === "MISSION" && !a.director)).toBe(false);
      expect(again.plan.actions.filter((a) => a.kind === "MISSION").every((a) => a.kind === "MISSION" && a.director && a.theme === -1)).toBe(true);
      // one global plan per cycle (plus one per country with products evaluated on its Amazon)
      expect(await db!.directorPlan.count({ where: { trigger: `autopilot:${r.cycleId}`, market: "GLOBAL" } })).toBe(1);
      expect(again.plan.dailyReport).toBe(false);
      expect(again.plan.actions.some((a) => a.kind === "WINNERS")).toBe(false);
      expect(again.plan.actions.some((a) => a.kind === "REVIEW" && reviewed.kind === "REVIEW" && a.evaluationId === reviewed.evaluationId)).toBe(false);
      const ov = await rt.overview();
      expect(ov.cycles).toHaveLength(2);
      expect(ov.report).toMatchObject({ date: "2030-05-06" });
      expect(ov.tasks.map((t) => t.key)).toContain("code-agent");

      // F16 · the delegated CEO decides the reviewed product with the rules, records why, and can be undone
      if (reviewed.kind !== "REVIEW") throw new Error("unreachable");
      const stageBefore = (await db!.product.findUniqueOrThrow({ where: { id: reviewed.productId } })).stage;
      const facts = await rt.delegationFacts();
      // the delegated CEO reads today's Top 5 screening: the reviewed product was screened (approves only if it clears every gate)
      expect(facts.topPicks?.date).toBe("2030-05-06");
      expect(reviewed.productId in facts.topPicks!.screened).toBe(true);
      expect(facts.proposals.find((p) => p.evaluationId === reviewed.evaluationId)).toMatchObject({ verdict: expect.any(String), jarvisRunId: turn.id });
      const d = await rt.decide(r.cycleId!, (x) => x.kind === "PRODUCT" && x.evaluationId === reviewed.evaluationId);
      expect(d.results).toHaveLength(1);
      expect(d.results[0]).toMatchObject({ kind: "DECIDE", status: "SUCCEEDED" });
      const decision = await db!.decision.findFirstOrThrow({ where: { evaluationId: reviewed.evaluationId }, include: { product: true } });
      expect(decision).toMatchObject({ decidedBy: DELEGATION_POLICY.decidedBy, jarvisRunId: turn.id, stageBefore });
      expect(decision.rationale.length).toBeGreaterThan(10);
      expect((await rt.inbox()).some((i) => i.key === `product:${reviewed.evaluationId}`)).toBe(false);
      expect((await rt.delegatedLog()).some((l) => l.decisionId === decision.id)).toBe(true);
      await rt.revertDecision(decision.id);
      expect((await db!.product.findUniqueOrThrow({ where: { id: reviewed.productId } })).stage).toBe(stageBefore);
      await expect(rt.revertDecision((await db!.decision.findFirstOrThrow({ where: { evaluationId: reviewed.evaluationId, decidedBy: "CEO" } })).id)).rejects.toThrow(/CEO delegado/);
    } finally {
      await db!.autopilotCycle.deleteMany({});
      await db!.autopilotSetting.deleteMany({});
      await db!.swarmMission.deleteMany({ where: ownMissions });
      // the reviews' Jarvis turns (and their six agents) are dated 2030: they would crowd out every other test's turns
      const ownRuns = await db!.agentRun.findMany({ where: { startedAt: ownMissions.createdAt }, select: { id: true } });
      const runIds = ownRuns.map((x) => x.id);
      await db!.decision.updateMany({ where: { jarvisRunId: { in: runIds } }, data: { jarvisRunId: null } });
      await db!.agentMessage.deleteMany({ where: { runId: { in: runIds } } });
      await db!.agentRun.updateMany({ where: { id: { in: runIds } }, data: { parentRunId: null } });
      await db!.agentRun.deleteMany({ where: { id: { in: runIds } } });
      await db!.winnersReport.deleteMany({ where: { reportDate: "2030-05-06" } });
      // its delegated decisions share the same instant: left behind they would crowd the delegated log of the next run
      await db!.decision.deleteMany({ where: { decidedBy: DELEGATION_POLICY.decidedBy, decidedAt: at } });
    }
  }, 120_000);

  it("Mejora 10 · usuarios con roles y registro de auditoría (scrypt, desactivar corta el acceso, secretos ocultos)", async () => {
    const at = new Date("2030-03-01T10:00:00Z");
    const access = createAccessRuntime({ db: db!, clock: () => at });
    const email = `ana.${process.pid}.${Date.now().toString(36)}@example.com`;
    try {
      await expect(access.createUser({ email, name: "Ana", role: "VIEWER", password: "corta" }, "test")).rejects.toThrow(/12 caracteres/);
      await expect(access.createUser({ email: "no-es-correo", name: "Ana", role: "VIEWER", password: "una-clave-larga-1" }, "test")).rejects.toThrow(/Correo/);
      const u = await access.createUser({ email: `  ${email.toUpperCase()} `, name: "Ana", role: "VIEWER", password: "una-clave-larga-1" }, "test");
      expect(u).toMatchObject({ email, role: "VIEWER", active: true, createdBy: "test" });
      expect(u).not.toHaveProperty("passwordHash");
      const row = await db!.user.findUniqueOrThrow({ where: { id: u.id } });
      expect(row.passwordHash).toMatch(/^scrypt\$32768\$8\$1\$/);
      expect(row.passwordHash).not.toContain("una-clave");
      expect(await verifyPassword("una-clave-larga-1", row.passwordHash)).toBe(true);
      await expect(access.createUser({ email, name: "Otra", role: "OWNER", password: "una-clave-larga-1" }, "test")).rejects.toThrow(/Ya existe/);

      expect(await access.authenticate(email, "mal-la-clave-xx")).toBeNull();
      expect(await access.authenticate("nadie@example.com", "una-clave-larga-1")).toBeNull();
      expect(await access.authenticate(email.toUpperCase(), "una-clave-larga-1")).toEqual({ id: u.id, email, name: "Ana", role: "VIEWER" });
      expect((await db!.user.findUniqueOrThrow({ where: { id: u.id } })).lastLoginAt?.toISOString()).toBe(at.toISOString());

      await access.update(u.id, { role: "OPERATOR" });
      expect(await access.current(u.id)).toEqual({ id: u.id, name: "Ana", role: "OPERATOR", markets: [] });
      await access.update(u.id, { active: false });
      expect(await access.current(u.id)).toBeNull();
      expect(await access.authenticate(email, "una-clave-larga-1")).toBeNull();
      await access.update(u.id, { active: true, password: "otra-clave-larga-2" });
      expect(await access.authenticate(email, "una-clave-larga-1")).toBeNull();
      expect(await access.authenticate(email, "otra-clave-larga-2")).not.toBeNull();

      const fd = new FormData();
      fd.set("userId", u.id); fd.set("password", "otra-clave-larga-2"); fd.set("note", "x".repeat(200)); fd.set("$ACTION_ID_abc", "");
      const detail = summarizeArgs(["ROLE", fd]);
      expect(JSON.stringify(detail)).not.toContain("otra-clave");
      expect(JSON.stringify(detail)).toContain("[oculto]");
      expect(JSON.stringify(detail)).not.toContain("x".repeat(100));
      await access.record({ actorId: u.id, actorName: "Ana", role: "OPERATOR", action: "decideAction", outcome: "OK", path: "/jarvis", detail });
      await access.record({ actorId: u.id, actorName: "Ana", role: "VIEWER", action: "decideAction", outcome: "DENIED", path: "/jarvis" });
      const mine = (await access.trail({ actor: "ana", action: "decide" })).filter((e) => e.actorId === u.id);
      expect(mine.map((e) => e.outcome)).toEqual(["DENIED", "OK"]);
      expect((await access.trail({ outcome: "DENIED", actor: "Ana" })).every((e) => e.outcome === "DENIED")).toBe(true);
    } finally {
      await db!.auditEvent.deleteMany({ where: { at } });
      await db!.user.deleteMany({ where: { email } });
    }
  }, 60_000);

  it("Director de Proyecto: plans the first investment over the pipeline, stores it and reuses the CEO's budget", async () => {
    const at = new Date("2031-03-03T09:00:00Z");
    const rt = createDirectorRuntime({ db: db!, env: { EVOLVIX_MODE: "SANDBOX" }, clock: () => at });
    const ids: string[] = [];
    try {
      const first = await rt.run("test", { productEur: 4000, ppcCapEur: 1500, includeLaunchExtras: false }, "Prueba");
      ids.push(first.id);
      expect(first.plan.date).toBe("2031-03-03");
      expect(first.plan.budget).toMatchObject({ productEur: 4000, ppcCapEur: 1500, includeLaunchExtras: false });
      expect(["LISTO", "CONDICIONAL", "ESPERAR", "SIN_CANDIDATOS"]).toContain(first.plan.status);
      expect(first.lines.length).toBeGreaterThan(0);
      if (first.plan.chosen) {
        // the lot never spends more than the product budget; launch extras were left out; PPC is apart
        expect(first.plan.chosen.lot.spentEur).toBeLessThanOrEqual(4000 + 1e-6);
        expect(first.plan.chosen.investment.launchExtrasEur).toBe(0);
        expect(first.plan.chosen.actions.some((a) => a.owner === "CEO" && a.kind === "PAGO")).toBe(true);
      }
      const row = await db!.directorPlan.findUniqueOrThrow({ where: { id: first.id } });
      expect(row).toMatchObject({ planDate: "2031-03-03", productEur: 4000, ppcCapEur: 1500, includeLaunchExtras: false, createdBy: "Prueba", mode: "SANDBOX" });
      expect(await rt.currentBudget()).toEqual({ productEur: 4000, ppcCapEur: 1500, includeLaunchExtras: false, marketplaces: ["AMAZON_US"], niche: null, maxLossEur: null });
      expect(first.plan.store?.settings.marketplaces).toEqual(["AMAZON_US"]);

      // a run without a budget (autopilot) reuses the last one; the latest plan is the newest row
      const again = await rt.run("autopilot:test");
      ids.push(again.id);
      expect(again.plan.budget.productEur).toBe(4000);
      expect((await rt.latest())!.id).toBe(again.id);
      await expect(rt.run("test", { productEur: 0 })).rejects.toThrow(/presupuesto/);

      // the whole team works for the project: 33 nodes of the org chart + the sector specialists, each with what it does for the chosen product
      const team = await rt.team();
      expect(team.members.length).toBeGreaterThanOrEqual(33);
      expect(team.members.find((m) => m.key === "PROJECT_DIRECTOR")).toBeTruthy();
      const orders = await rt.orders();
      if (again.plan.chosen) {
        expect(team.summary).toMatch(again.plan.chosen.name);
        // a review not done (or older than the policy) is ordered; otherwise the reason is in the notes
        expect(orders.review !== null || orders.notes.some((n) => /revisó/.test(n))).toBe(true);
        expect(again.plan.chosen.team).not.toBeNull();
      } else expect(orders).toMatchObject({ review: null, mission: null });

      // Jarvis reads the same plan (project_plan): latest row, compact, with the after-tax figure per scenario
      const snap = (await createRepos(db!).jarvisData.projectPlan())!;
      expect(snap).toMatchObject({ planId: again.id, planDate: "2031-03-03", status: again.plan.status, budgetEur: 4000 });
      if (again.plan.chosen) {
        expect(snap.chosen!.units).toBe(again.plan.chosen.lot.units);
        expect(snap.chosen!.scenarios.find((x) => x.key === "BASE")!.afterTaxEur).toBe(again.plan.chosen.desk.tax.afterTax.find((x) => x.key === "BASE")!.afterTaxEur);
        expect(snap.chosen!.actions.length).toBe(again.plan.chosen.actions.length);
      } else expect(snap.chosen).toBeNull();

      // the niche dossier of the chosen product: evaluation, Xray, photos (never invented) and the risk control
      const dos = await rt.dossier();
      if (again.plan.chosen) {
        expect(dos!.planId).toBe(again.id);
        expect(dos!.dossier.product.productId).toBe(again.plan.chosen.productId);
        expect(dos!.dossier.why.metrics.length).toBe(12);
        expect(dos!.dossier.numbers!.rigor!.policyVersion).toBe("evolvix-rigor-2026.12");
        for (const c of dos!.dossier.competitors) expect(c.image === null || c.image.startsWith("/sandbox/amazon/")).toBe(true);
        expect(dos!.dossier.competitorImagesNote).toMatch(/SP-API Catalog|sin Xray/);
      } else expect(dos).toBeNull();

      // the creative studio (Head of Marketing + Head of Design) of the same product, and both heads in the team
      const st = await rt.studio();
      if (again.plan.chosen) {
        expect(st!.studio.productId).toBe(again.plan.chosen.productId);
        expect(st!.studio.design.gallery).toHaveLength(7);
        expect(st!.studio.marketing.listing.title.length).toBeLessThanOrEqual(200);
        const team = await rt.team();
        expect(team.members.find((m) => m.key === "HEAD_MARKETING")!.href).toBe("/director/estudio");
      } else expect(st).toBeNull();
    } finally {
      await db!.directorPlan.deleteMany({ where: { id: { in: ids } } });
    }
  }, 60_000);
});
