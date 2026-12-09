import type { Prisma, PrismaClient } from "@prisma/client";
import { probeAnthropic, probeOpenAI, llmVendor } from "@evolvix/agents";
import { createIntelligenceConnectors, DataContractError, INTEL_POLICY, SourceNotConfiguredError, type IntelPolicy } from "@evolvix/intelligence";
import { createEmbedder } from "@evolvix/jarvis";
import {
  AMAZON_MARKETPLACES, anonymizeCapture, CaptureLeakError, capturingTransport, createMarketplaceGateway, fetchTransport, recordingGroups, secretValues,
  type AnonymisedCapture, type CapturedExchange, type Recording, type Transport,
} from "@evolvix/marketplaces";
import {
  CONNECTIONS, connectionsOverview, fieldNames, probeConnection, READINESS_KEYS, READINESS_POLICY, readinessOverview, runReadiness,
  type ConnectionKey, type Helium10Import, type ProbeResult, type ReadinessResult, type ReadinessSamples, type ScraperRun,
} from "@evolvix/ops";
import type { MarketplaceId } from "@evolvix/gatekeeper";
import { getPrisma } from "./client.js";

type Env = Record<string, string | undefined>;

/** Demo/test niches never count as real Helium 10 data. */
const DEMO_PROJECT = /sandbox|demo|e2e|prueba/i;

/**
 * Composition root of the Conexiones room (F10): status from the environment's variable names, read-only
 * credential checks persisted as ConnectionCheck, and the data-contract violations the swarm has met.
 */
export interface ReadinessRunOptions {
  /** Keep an anonymised capture of every exchange (F12·E2: the real formats the mapping is adjusted to). */
  capture?: boolean;
  /** Run in SANDBOX over an anonymised capture instead of the versioned recordings (its label, its recordings). */
  replay?: { label: string; recordings: Recording[] };
  /** Samples to use instead of the pipeline's (a replay uses the ones the capture was taken with). */
  samples?: ReadinessSamples;
}

export type ReadinessRun = ReadinessResult & { capture?: AnonymisedCapture | { error: string } };

export function createConnectionsRuntime(opts: { db?: PrismaClient; env?: Env; clock?: () => Date; transport?: Transport; now?: () => number } = {}) {
  const db = opts.db ?? getPrisma();
  const env = opts.env ?? process.env;
  const clock = opts.clock ?? (() => new Date());
  const transport = opts.transport ?? fetchTransport(15_000);
  const now = opts.now ?? (() => performance.now());

  async function helium10() {
    const imports = await db.dataImport.findMany({
      where: { supersededAt: null, status: "SUCCEEDED" },
      select: { source: true, project: { select: { name: true } } },
    });
    const real = imports.filter((i) => i.project && !DEMO_PROJECT.test(i.project.name));
    return { real: real.length, niches: new Set(real.map((i) => i.project!.name)).size };
  }

  async function overview() {
    const h10 = await helium10();
    const base = connectionsOverview(env, { manualReady: { HELIUM10: h10.real > 0 } });
    const checks = await db.connectionCheck.findMany({ orderBy: [{ checkedAt: "desc" }, { id: "desc" }], take: 300 });
    const last = new Map<string, (typeof checks)[number]>();
    for (const c of checks) if (!last.has(c.key)) last.set(c.key, c);
    const since = new Date(clock().getTime() - 30 * 86_400_000);
    const violations = await db.swarmTask.findMany({
      where: { status: "FAILED", message: { contains: "Contrato de datos" }, finishedAt: { gte: since } },
      orderBy: { finishedAt: "desc" }, take: 20,
      select: { id: true, agentKey: true, message: true, finishedAt: true, missionId: true },
    });
    return { ...base, helium10: h10, lastCheck: Object.fromEntries(last), violations };
  }

  const deps = {
    transport, clock, now, metaGraphVersion: INTEL_POLICY.meta.graphApiVersion,
    // the AI source: OpenAI (default) or Claude if EVOLVIX_LLM_PROVIDER=anthropic
    openai: (e: Env) => (llmVendor(e) === "anthropic" ? probeAnthropic(e) : probeOpenAI(e)),
    embeddings: async (e: Env) => {
      const embedder = createEmbedder({ ...e, EVOLVIX_MODE: "LIVE" });
      const [v] = await embedder.embed(["evolvix connection check"], "query");
      if (!v || v.length !== embedder.dimensions) throw new Error(`El modelo devolvió ${v?.length ?? 0} dimensiones; la memoria necesita ${embedder.dimensions}.`);
      return `Clave válida; el modelo ${embedder.model} devuelve ${v.length} dimensiones.`;
    },
  };

  async function record(r: ProbeResult, trigger: string) {
    // an unconfigured source was not checked: the room already lists what it lacks, nothing to store
    if (r.ok === null && r.detail.startsWith("Sin configurar")) return r;
    await db.connectionCheck.create({
      data: { key: r.key, ok: r.ok, mode: r.mode, detail: r.detail, latencyMs: r.latencyMs, checks: r.checks as unknown as Prisma.InputJsonValue, trigger, checkedAt: clock() },
    });
    return r;
  }

  async function probe(key: ConnectionKey, trigger: string): Promise<ProbeResult> {
    return record(await probeConnection(key, env, deps), trigger);
  }

  /** Every source that has an automatic check and is configured (the rest are reported without calling anything). */
  async function probeAll(trigger: string, only?: readonly string[]): Promise<ProbeResult[]> {
    return Promise.all(CONNECTIONS.filter((c) => c.probe && (!only?.length || only.includes(c.key))).map((c) => probe(c.key, trigger)));
  }

  // ─── F12 · go-live check ──────────────────────────────────────────────────────────────────────────────────
  const mode = env.EVOLVIX_MODE === "LIVE" ? "LIVE" : "SANDBOX";

  /** Samples: env overrides, else the pipeline (own listings, latest real mission), else the policy default. */
  async function samples(): Promise<ReadinessSamples> {
    const listings = await db.marketListing.findMany({
      where: { externalId: { not: null }, product: { stage: { notIn: ["ARCHIVED"] } } },
      select: { marketplace: true, externalId: true, product: { select: { name: true } } }, orderBy: { id: "asc" },
    });
    const amazon: ReadinessSamples["amazon"] = {};
    const forced = env.EVOLVIX_READINESS_ASIN?.trim();
    for (const mp of Object.keys(AMAZON_MARKETPLACES) as MarketplaceId[]) {
      const own = listings.find((l) => l.marketplace === mp)?.externalId;
      if (forced || own) amazon[mp] = forced || own!;
    }
    const mission = await db.swarmMission.findFirst({ where: { status: { in: ["SUCCEEDED", "PARTIAL"] }, mode }, orderBy: { createdAt: "desc" }, select: { keywords: true } });
    const keyword = env.EVOLVIX_READINESS_KEYWORD?.trim() || mission?.keywords[0] || READINESS_POLICY.sampleKeyword;
    const walmart = listings.find((l) => l.marketplace === "WALMART_US");
    const tracked = await db.launchTracking.findMany({ where: { active: true }, select: { marketplace: true } });
    const adsMarketplaces = [...new Set(tracked.map((t) => AMAZON_MARKETPLACES[t.marketplace as MarketplaceId]?.id).filter((x): x is string => Boolean(x)))];
    return { amazon, walmartQuery: walmart?.product.name ?? null, keyword, adsMarketplaces };
  }

  /** Swarm scrapers with small batches in LIVE (provider credits); SANDBOX keeps the recorded requests. */
  async function scrapers(key: "APIFY" | "META_ADS" | "BRIGHTDATA", keyword: string, run: { wrap?: (t: Transport) => Transport; recordings?: Recording[] } = {}): Promise<ScraperRun[]> {
    const n = READINESS_POLICY.scraperMaxItems;
    const policy: IntelPolicy | undefined = mode === "LIVE"
      ? { ...INTEL_POLICY, tiktok: { ...INTEL_POLICY.tiktok, maxItems: n }, factory: { ...INTEL_POLICY.factory, maxItems: n }, meta: { ...INTEL_POLICY.meta, maxPages: 1 } }
      : undefined;
    const conn = createIntelligenceConnectors(run.recordings ? { ...env, EVOLVIX_MODE: "SANDBOX" } : env, {
      clock, latency: false, ...(mode === "LIVE" && !run.recordings ? { transport } : {}), ...(policy && !run.recordings ? { policy } : {}),
      ...(run.wrap ? { wrap: run.wrap } : {}), ...(run.recordings ? { recordings: run.recordings } : {}),
    });
    const src = conn.forRun(() => {});
    const cfg = conn.config;
    const jobs: Array<{ source: string; configured: boolean; run: () => Promise<unknown[]> }> = [];
    if (key === "APIFY") {
      const a = cfg.apify?.actors ?? {};
      jobs.push({ source: "TikTok Shop", configured: Boolean(cfg.apify && a.TIKTOK), run: () => src.tiktok(keyword, "US") });
      jobs.push({ source: "Meta Ad Library (US)", configured: Boolean(cfg.apify && a.META), run: () => src.metaScraper(keyword, "US") });
      if (cfg.factoryProvider.ALIBABA === "APIFY") jobs.push({ source: "Alibaba", configured: Boolean(cfg.apify && a.ALIBABA), run: () => src.factory(keyword, "ALIBABA") });
      if (cfg.factoryProvider["1688"] === "APIFY") jobs.push({ source: "1688", configured: Boolean(cfg.apify && a["1688"]), run: () => src.factory(keyword, "1688") });
      jobs.push({ source: "Temu", configured: Boolean(cfg.apify && a.TEMU), run: () => src.scraped(keyword, "TEMU_US") });
      jobs.push({ source: "AliExpress", configured: Boolean(cfg.apify && a.ALIEXPRESS), run: () => src.scraped(keyword, "ALIEXPRESS_US") });
    } else if (key === "META_ADS") {
      jobs.push({ source: "Meta Graph ads_archive (UE)", configured: Boolean(cfg.metaToken), run: () => src.metaGraph(keyword, ["DE"]) });
    } else {
      for (const p of ["ALIBABA", "1688"] as const) {
        if (cfg.factoryProvider[p] === "BRIGHTDATA") jobs.push({ source: `${p === "ALIBABA" ? "Alibaba" : "1688"} (Bright Data)`, configured: Boolean(cfg.brightData), run: () => src.factory(keyword, p) });
      }
      if (!jobs.length) jobs.push({ source: "Bright Data", configured: false, run: async () => [] });
    }
    return Promise.all(jobs.map(async (j): Promise<ScraperRun> => {
      if (!j.configured) return { source: j.source, configured: false, items: 0, error: `${j.source}: sin configurar`, contract: null, observedFields: [] };
      try {
        const items = await j.run();
        return { source: j.source, configured: true, items: items.length, error: null, contract: null, observedFields: fieldNames(items) };
      } catch (e) {
        if (e instanceof SourceNotConfiguredError) return { source: j.source, configured: false, items: 0, error: e.message, contract: null, observedFields: [] };
        if (e instanceof DataContractError) {
          return { source: j.source, configured: true, items: e.check.items, error: e.check.reason, observedFields: [],
            contract: { fields: e.check.fields.map((f) => ({ label: f.label, level: f.level, coverage: f.coverage, min: f.min, ok: f.ok })) } };
        }
        return { source: j.source, configured: true, items: 0, error: e instanceof Error ? e.message : String(e), contract: null, observedFields: [] };
      }
    }));
  }

  async function helium10Imports(): Promise<Helium10Import[]> {
    const imports = await db.dataImport.findMany({
      where: { supersededAt: null, status: "SUCCEEDED", source: { in: ["HELIUM10_XRAY", "HELIUM10_CEREBRO", "HELIUM10_MAGNET", "HELIUM10_BLACKBOX"] } },
      select: { source: true, rowsTotal: true, rowsOk: true, rowsRejected: true, project: { select: { name: true } } },
    });
    return imports.filter((i) => i.project && !DEMO_PROJECT.test(i.project.name))
      .map((i) => ({ source: i.source, niche: i.project!.name, rowsTotal: i.rowsTotal, rowsOk: i.rowsOk, rowsRejected: i.rowsRejected }));
  }

  async function checkReadiness(key: ConnectionKey, trigger: string, s?: ReadinessSamples, run: ReadinessRunOptions = {}): Promise<ReadinessRun> {
    const sink: CapturedExchange[] = [];
    const wrap = run.capture ? (t: Transport) => capturingTransport(t, sink, now) : undefined;
    const replayEnv = run.replay ? { ...env, EVOLVIX_MODE: "SANDBOX" } : env;
    const gateway = createMarketplaceGateway(replayEnv, {
      clock, ...(wrap ? { wrap } : {}), ...(run.replay ? { recordings: recordingGroups(run.replay.recordings) } : {}),
    }).gateway;
    const r = await runReadiness(key, {
      mode: run.replay ? "SANDBOX" : mode, gateway, samples: run.samples ?? s ?? (await samples()), clock, now, helium10: helium10Imports,
      scrapers: (k, kw) => scrapers(k, kw, { ...(wrap ? { wrap } : {}), ...(run.replay ? { recordings: run.replay.recordings } : {}) }),
      ...(run.replay ? { replayOfCapture: run.replay.label } : {}),
    });
    if (r.status !== "NOT_APPLICABLE") {
      await db.readinessCheck.create({
        data: {
          key: r.key, status: r.status, mode: run.replay ? "CAPTURE" : r.mode, production: r.production, summary: r.summary, sample: r.sample,
          findings: r.findings as unknown as Prisma.InputJsonValue, observedFields: r.observedFields, calls: r.calls, latencyMs: r.latencyMs,
          policyVersion: READINESS_POLICY.version, trigger, checkedAt: clock(),
        },
      });
    }
    if (!run.capture) return r;
    if (!sink.length) return { ...r, capture: { error: "Sin llamadas que capturar (fuente sin configurar o sin muestra)." } };
    try {
      return { ...r, capture: anonymizeCapture(sink, { recordedAt: clock().toISOString(), secrets: secretValues(env) }) };
    } catch (e) {
      if (e instanceof CaptureLeakError) return { ...r, capture: { error: e.message } };
      throw e;
    }
  }

  async function checkAllReadiness(trigger: string, run: ReadinessRunOptions = {}): Promise<ReadinessRun[]> {
    const s = run.samples ?? (await samples());
    return Promise.all(READINESS_KEYS.map((k) => checkReadiness(k, trigger, s, run)));
  }

  async function readiness() {
    const rows = await db.readinessCheck.findMany({ orderBy: [{ checkedAt: "desc" }, { id: "desc" }], take: 300 });
    const last = new Map<string, ReadinessResult & { checkedAt: Date; trigger: string }>();
    for (const r of rows) {
      if (last.has(r.key)) continue;
      last.set(r.key, {
        key: r.key as ConnectionKey, status: r.status as ReadinessResult["status"], mode: r.mode as ReadinessResult["mode"], production: r.production,
        summary: r.summary, sample: r.sample, findings: r.findings as unknown as ReadinessResult["findings"], observedFields: r.observedFields as string[],
        calls: r.calls, latencyMs: r.latencyMs, checkedAt: r.checkedAt, trigger: r.trigger,
      });
    }
    const results = [...last.values()];
    return { ...readinessOverview(results), last: Object.fromEntries(last), mode, samples: await samples() };
  }

  return { db, overview, probe, probeAll, readiness, samples, checkReadiness, checkAllReadiness };
}
export type ConnectionsRuntime = ReturnType<typeof createConnectionsRuntime>;
