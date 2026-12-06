import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseHelium10, readSandboxFixture, buildSignals } from "@evolvix/connectors";
import { evaluateCandidate, SILICONE_CONTAINERS } from "@evolvix/gatekeeper";
import { AgentRuntime, SandboxProvider, sandboxContext } from "@evolvix/agents";
import { PrismaClient } from "@prisma/client";
import { createRepos } from "../src/index.js";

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
    const list = await repos.evaluations.list(500);
    expect(list.some((e) => e.id === again.id)).toBe(true);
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
});
