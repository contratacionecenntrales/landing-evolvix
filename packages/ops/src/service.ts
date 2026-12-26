import { DEFAULT_POLICY, type GatekeeperPolicy, type PortfolioResult } from "@evolvix/gatekeeper";
import { buildBriefing, JARVIS_POLICY, type JarvisData, type JarvisPolicy } from "@evolvix/jarvis";
import { AMAZON_MARKETPLACES, type AmazonMarketView, type FeeQuote, type ListingSync, type MarketplaceGateway } from "@evolvix/marketplaces";
import {
  evaluationChangeAlerts, evaluationStateAlerts, feeAlerts, observationAlerts, reconcileAlerts, SEVERITY_RANK, syncErrorAlert,
  type DetectedAlert, type EvaluationRef,
} from "./alerts.js";
import type { Notification, Notifier } from "./notifier.js";
import { OPS_POLICY, type OpsPolicy } from "./policy.js";
import { PORTFOLIO_ALERT_KINDS, portfolioAlerts } from "./portfolio-watch.js";
import { refreshEvaluation } from "./refresh.js";
import type { OpsStore } from "./store.js";
import { buildLaunchReading, type LaunchReading, type LaunchTarget } from "./sales.js";
import { INVENTORY_ALERT_KINDS, inventoryAlerts, planInventory, type InventoryStatus } from "./inventory.js";
import { buildMarketStudy } from "./study.js";

export interface OpsDeps {
  store: OpsStore;
  /** A fresh gateway per job (token caches and TikTok settlement samples live for one run). */
  gateway: () => MarketplaceGateway;
  data: JarvisData;
  notifier: Notifier;
  clock: () => Date;
  policy?: OpsPolicy;
  gatekeeper?: GatekeeperPolicy;
  /** F10·E2: the policy in force, read at the start of each job (a calibration the CEO accepts applies from the next job). */
  gatekeeperPolicy?: () => Promise<GatekeeperPolicy>;
  jarvisPolicy?: JarvisPolicy;
  /** F8: the bulk analysis of the pipeline (implemented over Postgres by @evolvix/db). */
  portfolio?: PortfolioWatchPort;
  /** F11: the launches the CEO follows, their readings and the learning loop (implemented by @evolvix/db). */
  launches?: LaunchSalesPort;
}

/** F11 · persistence of the weekly sales job. */
export interface LaunchSalesPort {
  /** Active launches with an own external id, each with the evaluation its go decision used. */
  targets(): Promise<LaunchTarget[]>;
  saveReading(runId: string, reading: LaunchReading): Promise<{ id: string }>;
  /**
   * Calibrate when the recorded launch results changed since the last calibration (input hash). Returns null
   * when nothing changed; `proposed` carries the version when the run left a proposal waiting for the CEO.
   */
  /** `minHours`: skip when the latest calibration is more recent (the scheduled job reads sales every 2 h). */
  calibrateIfChanged(trigger: string, minHours?: number): Promise<{ runId: string; status: string; proposed: { version: string; changes: number } | null } | null>;
}

export interface LaunchSalesSummary {
  runId: string;
  status: "SUCCEEDED" | "PARTIAL" | "FAILED";
  launches: number;
  ready: number;
  incomplete: number;
  failed: number;
  /** F11·E2 · ready readings whose TACoS came from Amazon Ads (the CEO only confirms it). */
  withAds: number;
  apiCalls: number;
  modes: string[];
  readings: Array<{ readingId: string; trackingId: string; productId: string; marketplace: string; status: string; units: number | null; netMargin: number | null; suggestedTacos: number | null; observedDays: number; problems: string[]; stock?: { status: InventoryStatus; detail: string } | null }>;
  calibration: { runId: string; status: string; proposed: { version: string; changes: number } | null } | null;
  /** Mejora 6 · readings by inventory status (OK, REORDER_NOW, STOCKOUT_RISK…). */
  inventory: Partial<Record<InventoryStatus, number>>;
  alertsCreated: number;
  alertsUpdated: number;
  alertsResolved: number;
  notified: string;
}

/** Alert kinds each job owns: a job only reconciles its own (F8, F11). */
export const SALES_ALERT_KINDS = ["SALES_READ_FAILED", ...INVENTORY_ALERT_KINDS] as const;

/** A new round of the whole pipeline through the bulk analysis, with the previous pipeline round to compare. */
export interface PortfolioWatchPort {
  /** null when no product of the pipeline has an evaluation yet. */
  pipelineRound(trigger: string): Promise<{
    portfolioRunId: string;
    previousRunId: string | null;
    result: PortfolioResult;
    previous: PortfolioResult | null;
    /** Covered products (in a pipeline round the candidate id is the product id). */
    productIds: string[];
  } | null>;
}

export interface PortfolioWatchSummary {
  runId: string;
  status: "SUCCEEDED" | "FAILED";
  portfolioRunId: string | null;
  previousRunId: string | null;
  products: number;
  finalists: number;
  previousFinalists: number | null;
  alerts: Array<{ kind: string; severity: string; productId: string; title: string }>;
  alertsCreated: number;
  alertsUpdated: number;
  alertsResolved: number;
  notified: string;
}

export interface SyncPayload { productIds?: string[]; trigger: string }

export interface SyncSummary {
  runId: string;
  status: "SUCCEEDED" | "PARTIAL" | "FAILED";
  listings: number;
  observations: number;
  feeQuotes: number;
  apiCalls: number;
  reevaluated: Array<{ productId: string; evaluationId: string; verdict: string; totalScore: number; changes: number }>;
  alertsCreated: number;
  alertsUpdated: number;
  alertsResolved: number;
  errors: Array<{ listingId: string; marketplace: string; step: string; message: string }>;
  modes: string[];
  notified: string;
}

export interface StudyPayload { productIds?: string[]; trigger: string }

export interface StudySummary {
  runId: string;
  status: "SUCCEEDED" | "PARTIAL" | "FAILED";
  products: number;
  apiCalls: number;
  studies: Array<{ productId: string; studyId: string; asin: string; listed: number; viable: number; best: string | null }>;
  errors: Array<{ productId: string; marketplace: string; step: string; message: string }>;
  modes: string[];
}

export interface BriefingSummary { runId: string; briefingId: string; openAlerts: number; notified: string }

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** The operations jobs. Pure orchestration over ports: same code inline (no Redis) or in a BullMQ worker. */
export class OpsService {
  constructor(private readonly deps: OpsDeps) {}

  private get policy() { return this.deps.policy ?? OPS_POLICY; }

  private async gk(): Promise<GatekeeperPolicy> {
    return this.deps.gatekeeperPolicy ? this.deps.gatekeeperPolicy() : (this.deps.gatekeeper ?? DEFAULT_POLICY);
  }

  /**
   * Marketplace sync: observation + fees per listing → snapshots and fee quotes → re-evaluation
   * of each product whose fees changed → alert detection, reconciliation and notification.
   */
  async syncMarketplaces(payload: SyncPayload): Promise<SyncSummary> {
    const { store, clock } = this.deps;
    const run = await store.startRun("MARKETPLACE_SYNC", payload.trigger, clock());
    try {
      const summary = await this.doSync(run.id, payload);
      await store.finishRun(run.id, summary.status, clock(), { ...summary });
      return summary;
    } catch (e) {
      await store.finishRun(run.id, "FAILED", clock(), {}, errMsg(e));
      throw e;
    }
  }

  private async doSync(runId: string, payload: SyncPayload): Promise<SyncSummary> {
    const { store, clock } = this.deps;
    const gk = await this.gk();
    const gateway = this.deps.gateway();
    const listings = await store.listingsToSync(payload.productIds);
    const detected: DetectedAlert[] = [];
    const syncs: ListingSync[] = [];
    const summary: SyncSummary = {
      runId, status: "SUCCEEDED", listings: listings.length, observations: 0, feeQuotes: 0, apiCalls: 0, reevaluated: [],
      alertsCreated: 0, alertsUpdated: 0, alertsResolved: 0, errors: [], modes: [], notified: "",
    };

    // Sequential on purpose: marketplace rate limits are per seller account.
    for (const listing of listings) {
      const s = await gateway.sync(listing);
      syncs.push(s);
      summary.apiCalls += s.calls;
      if (!summary.modes.includes(s.mode)) summary.modes.push(s.mode);
      for (const e of s.errors) summary.errors.push({ listingId: listing.listingId, marketplace: listing.marketplace, ...e });
      if (s.observation) {
        const prev = await store.lastObservation(listing.listingId);
        await store.saveObservation(listing.listingId, s.observation, runId);
        summary.observations++;
        detected.push(...observationAlerts(s, prev, s.observation, this.policy));
      }
      if (s.fees) {
        const prev = await store.lastFeeQuote(listing.listingId);
        await store.saveFeeQuote(listing.listingId, s.fees, runId);
        summary.feeQuotes++;
        detected.push(...feeAlerts(s, prev, s.fees, this.policy));
      }
      detected.push(...syncErrorAlert(s));
    }

    const productIds = [...new Set(listings.map((l) => l.productId))];
    for (const productId of productIds) {
      const latest = await store.latestEvaluation(productId);
      if (!latest) continue;
      const ref = (evaluationId: string, result: typeof latest.result): EvaluationRef => ({
        evaluationId, productId, productName: latest.productName, primary: latest.input.primaryMarketplace, result,
      });
      const quotes = syncs.filter((s) => s.listing.productId === productId && s.fees).map((s) => s.fees as FeeQuote);
      const refreshed = refreshEvaluation(latest.input, quotes, clock(), gk);
      let current = ref(latest.evaluationId, latest.result);
      if (refreshed) {
        const saved = await store.saveEvaluation(productId, refreshed.input, refreshed.result, `sync:${runId}`);
        current = ref(saved.id, refreshed.result);
        summary.reevaluated.push({ productId, evaluationId: saved.id, verdict: refreshed.result.verdict, totalScore: refreshed.result.totalScore, changes: refreshed.changes.length });
        detected.push(...evaluationChangeAlerts(ref(latest.evaluationId, latest.result), current, this.policy));
      }
      detected.push(...evaluationStateAlerts(current, gk));
    }

    // the stress watch and the sales job own their alerts: a sync never closes them
    const foreign: readonly string[] = [...PORTFOLIO_ALERT_KINDS, ...SALES_ALERT_KINDS];
    const open = (await store.openAlerts()).filter((o) => !foreign.includes(o.kind));
    const scope = { productIds, listingIds: syncs.filter((s) => s.observation || !s.errors.length).map((s) => s.listing.listingId) };
    const { upsert, resolve } = reconcileAlerts(open, detected, scope);
    const created: DetectedAlert[] = [];
    for (const a of upsert) {
      const r = await store.upsertAlert(a, clock(), runId);
      if (r.created) { summary.alertsCreated++; created.push(a); } else summary.alertsUpdated++;
    }
    summary.alertsResolved = await store.resolveAlerts(resolve, clock(), `condición no detectada en la sincronización ${runId}`);

    const notifiable = created
      .filter((a) => this.policy.alerts.notify.includes(a.severity))
      .sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]);
    const n = await this.deps.notifier.notify(notifiable.map((a): Notification => ({ severity: a.severity, title: a.title, body: a.body, path: "/alertas" })));
    summary.notified = n.detail;

    if (summary.errors.length) summary.status = summary.observations + summary.feeQuotes > 0 ? "PARTIAL" : "FAILED";
    return summary;
  }

  /**
   * Cross-market Amazon study: every product's ASIN in the 6 Amazon marketplaces (catalog with
   * images, offers, fees at each Buy Box) → unit economics per marketplace with the Gatekeeper.
   * Read-only towards the pipeline: no evaluation, stage or alert changes.
   */
  async marketStudy(payload: StudyPayload): Promise<StudySummary> {
    const { store, clock } = this.deps;
    const gk = await this.gk();
    const run = await store.startRun("MARKET_STUDY", payload.trigger, clock());
    try {
      const gateway = this.deps.gateway();
      const targets = await store.studyTargets(payload.productIds);
      const summary: StudySummary = { runId: run.id, status: "SUCCEEDED", products: targets.length, apiCalls: 0, studies: [], errors: [], modes: [] };
      for (const t of targets) {
        // The six marketplaces of one product in parallel (NA and EU are separate rate-limit pools).
        // A marketplace served by the same Amazon store (Portugal → amazon.es) reuses that store's reading: no second call.
        const reads = new Map<string, Promise<AmazonMarketView>>();
        const views = await Promise.all(this.policy.study.marketplaces.map(async (m) => {
          const store = AMAZON_MARKETPLACES[m]?.id ?? m;
          const first = reads.get(store);
          if (!first) { const p = gateway.amazonMarketView(t.asin, m); reads.set(store, p); return p; }
          const v = await first;
          return { ...v, marketplace: m, observation: v.observation ? { ...v.observation, marketplace: m } : null, fees: v.fees ? { ...v.fees, marketplace: m } : null, errors: [], calls: 0 };
        }));
        const latest = await store.latestEvaluation(t.productId);
        const study = buildMarketStudy({
          productId: t.productId, productName: t.productName, asin: t.asin, views,
          candidate: latest?.input ?? null, evaluationId: latest?.evaluationId ?? null, generatedAt: clock(),
        }, this.policy, gk);
        const saved = await store.saveMarketStudy(run.id, study);
        for (const v of views) {
          summary.apiCalls += v.calls;
          for (const e of v.errors) summary.errors.push({ productId: t.productId, marketplace: v.marketplace, ...e });
        }
        for (const m of study.modes) if (!summary.modes.includes(m)) summary.modes.push(m);
        summary.studies.push({ productId: t.productId, studyId: saved.id, asin: t.asin, listed: study.summary.listed, viable: study.summary.viable, best: study.summary.best?.marketplace ?? null });
      }
      if (summary.errors.length) summary.status = summary.studies.some((s) => s.listed > 0) ? "PARTIAL" : "FAILED";
      await store.finishRun(run.id, summary.status, clock(), { ...summary });
      return summary;
    } catch (e) {
      await store.finishRun(run.id, "FAILED", clock(), {}, errMsg(e));
      throw e;
    }
  }

  /**
   * Weekly stress watch (F8): the pipeline through the bulk analysis again (today's date and policy),
   * compared with the previous pipeline round → alerts (finalist lost, eroded cushion, newly broken
   * scenarios, thin cushion). Stateful alerts of this job close when the condition is gone; the
   * marketplace alerts are out of its scope and never touched. It moves no product.
   */
  async portfolioWatch(trigger: string): Promise<PortfolioWatchSummary> {
    const { store, clock } = this.deps;
    if (!this.deps.portfolio) throw new Error("La vigilancia de cartera necesita el análisis masivo (PortfolioWatchPort).");
    const run = await store.startRun("PORTFOLIO_WATCH", trigger, clock());
    try {
      const round = await this.deps.portfolio.pipelineRound(trigger);
      const summary: PortfolioWatchSummary = {
        runId: run.id, status: "SUCCEEDED", portfolioRunId: round?.portfolioRunId ?? null, previousRunId: round?.previousRunId ?? null,
        products: round?.productIds.length ?? 0, finalists: round?.result.stats.finalists ?? 0,
        previousFinalists: round?.previous?.stats.finalists ?? null, alerts: [], alertsCreated: 0, alertsUpdated: 0, alertsResolved: 0, notified: "",
      };
      if (round) {
        const detected = portfolioAlerts(round.previous, round.result, { portfolioRunId: round.portfolioRunId, productIds: round.productIds }, this.policy);
        const open = (await store.openAlerts()).filter((a) => (PORTFOLIO_ALERT_KINDS as readonly string[]).includes(a.kind));
        const { upsert, resolve } = reconcileAlerts(open, detected, { productIds: round.productIds, listingIds: [] });
        const created: DetectedAlert[] = [];
        for (const a of upsert) {
          const r = await store.upsertAlert(a, clock(), run.id);
          if (r.created) { summary.alertsCreated++; created.push(a); } else summary.alertsUpdated++;
        }
        summary.alertsResolved = await store.resolveAlerts(resolve, clock(), `condición no detectada en la vigilancia de cartera ${run.id}`);
        summary.alerts = upsert.map((a) => ({ kind: a.kind, severity: a.severity, productId: a.productId, title: a.title }));
        const notifiable = created
          .filter((a) => this.policy.alerts.notify.includes(a.severity))
          .sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]);
        const n = await this.deps.notifier.notify(notifiable.map((a): Notification => ({ severity: a.severity, title: a.title, body: a.body, path: "/alertas" })));
        summary.notified = n.detail;
      }
      await store.finishRun(run.id, summary.status, clock(), { ...summary });
      return summary;
    } catch (e) {
      await store.finishRun(run.id, "FAILED", clock(), {}, errMsg(e));
      throw e;
    }
  }

  /**
   * F11 · weekly sales of the launched products: each followed launch is read through its connector (Amazon
   * Sales API, TikTok settlements), turned into a draft launch result with the Gatekeeper's unit economics and
   * stored for the CEO, who adds the TACoS. A failed reading raises its own stateful alert. At the end the
   * learning loop recalibrates if the recorded results changed, and a new proposal is pushed to the CEO.
   * It moves no product and writes no launch result by itself.
   */
  async launchSales(trigger: string): Promise<LaunchSalesSummary> {
    const { store, clock } = this.deps;
    if (!this.deps.launches) throw new Error("La lectura de ventas necesita el puerto de lanzamientos (LaunchSalesPort).");
    const port = this.deps.launches;
    const run = await store.startRun("LAUNCH_SALES", trigger, clock());
    try {
      const gateway = this.deps.gateway();
      const targets = await port.targets();
      const summary: LaunchSalesSummary = {
        runId: run.id, status: "SUCCEEDED", launches: targets.length, ready: 0, incomplete: 0, failed: 0, withAds: 0, apiCalls: 0, modes: [],
        readings: [], inventory: {}, calibration: null, alertsCreated: 0, alertsUpdated: 0, alertsResolved: 0, notified: "",
      };
      const detected: DetectedAlert[] = [];
      // Sequential on purpose: marketplace rate limits are per seller account.
      for (const t of targets) {
        const now = clock();
        const sales = await gateway.launchSales({ marketplace: t.marketplace, externalId: t.externalId, from: new Date(t.launchedAt), to: now });
        const reading = buildLaunchReading(t, sales, now);
        // Mejora 6 · stock cover and reorder point with the real velocity (Amazon Ads window when there is one)
        const ads = sales.advertising;
        reading.inventory = sales.inventory ? planInventory({
          inventory: sales.inventory, now, currency: sales.currency, candidate: t.evaluation?.input ?? null,
          recent: ads && ads.windowUnits !== null && ads.days > 0 ? { units: ads.windowUnits, days: ads.days } : null,
          period: sales.units !== null ? { units: sales.units, days: reading.observedDays } : null,
          landedCostPerUnit: reading.economics?.landedCost ?? null,
        }, await this.gk()) : null;
        if (reading.inventory) {
          summary.inventory[reading.inventory.status] = (summary.inventory[reading.inventory.status] ?? 0) + 1;
          detected.push(...inventoryAlerts(reading.inventory, t));
        }
        const saved = await port.saveReading(run.id, reading);
        summary.apiCalls += reading.apiCalls;
        if (!summary.modes.includes(reading.mode)) summary.modes.push(reading.mode);
        if (reading.status === "READY" && reading.suggestedTacos !== null) summary.withAds++;
        if (reading.status === "READY") summary.ready++; else if (reading.status === "INCOMPLETE") summary.incomplete++; else summary.failed++;
        summary.readings.push({ readingId: saved.id, trackingId: t.trackingId, productId: t.productId, marketplace: t.marketplace, status: reading.status,
          units: reading.units, netMargin: reading.economics?.netMargin ?? null, suggestedTacos: reading.suggestedTacos, observedDays: reading.observedDays, problems: reading.problems,
          stock: reading.inventory ? { status: reading.inventory.status, detail: reading.inventory.detail } : null });
        if (reading.status === "FAILED") {
          detected.push({
            kind: "SALES_READ_FAILED", severity: "WARNING", stateful: true, key: `SALES_READ_FAILED:${t.trackingId}`,
            productId: t.productId, listingId: t.listingId, marketplace: t.marketplace,
            title: `No se pudieron leer las ventas de ${t.productName} (${t.marketplace})`,
            body: `${reading.problems.join(" ")} El resultado del lanzamiento no se actualiza hasta que la lectura funcione.`,
            data: { trackingId: t.trackingId, readingId: saved.id, errors: reading.errors },
          });
        }
      }
      const open = (await store.openAlerts()).filter((a) => (SALES_ALERT_KINDS as readonly string[]).includes(a.kind));
      const scope = { productIds: targets.map((t) => t.productId), listingIds: targets.flatMap((t) => (t.listingId ? [t.listingId] : [])) };
      const { upsert, resolve } = reconcileAlerts(open, detected, scope);
      const notify: Notification[] = [];
      for (const a of upsert) {
        const r = await store.upsertAlert(a, clock(), run.id);
        if (r.created) { summary.alertsCreated++; if (this.policy.alerts.notify.includes(a.severity)) notify.push({ severity: a.severity, title: a.title, body: a.body, path: "/alertas" }); } else summary.alertsUpdated++;
      }
      summary.alertsResolved = await store.resolveAlerts(resolve, clock(), `ventas leídas en ${run.id}`);

      summary.calibration = await port.calibrateIfChanged(`sales:${run.id}`, trigger === "schedule" ? this.policy.salesCalibrationEveryHours : undefined);
      if (summary.calibration?.proposed) {
        const p = summary.calibration.proposed;
        notify.push({ severity: "WARNING", title: `Calibración pendiente de tu decisión: ${p.version}`,
          body: `Los resultados reales de los lanzamientos proponen ${p.changes} cambio(s) en la política del Gatekeeper. Nada se aplica hasta que lo aceptes.`, path: "/aprendizaje" });
      }
      summary.notified = (await this.deps.notifier.notify(notify)).detail;
      if (summary.failed) summary.status = summary.ready + summary.incomplete > 0 ? "PARTIAL" : "FAILED";
      await store.finishRun(run.id, summary.status, clock(), { ...summary });
      return summary;
    } catch (e) {
      await store.finishRun(run.id, "FAILED", clock(), {}, errMsg(e));
      throw e;
    }
  }

  /** Daily briefing: the same pure function Jarvis uses, plus the open marketplace alerts. Stored and pushed. */
  async dailyBriefing(trigger: string): Promise<BriefingSummary> {
    const { store, clock, data } = this.deps;
    const gk = await this.gk();
    const now = clock();
    const run = await store.startRun("DAILY_BRIEFING", trigger, now);
    try {
      const jp = this.deps.jarvisPolicy ?? JARVIS_POLICY;
      const since = new Date(now.getTime() - jp.briefing.failedRunsWindowHours * 3_600_000);
      const [products, runs, open, learning] = await Promise.all([
        data.pipeline(), data.recentRuns(since), store.openAlerts(), data.learningNotice ? data.learningNotice() : Promise.resolve(null),
      ]);
      const briefing = buildBriefing(products, runs, now, gk, jp, learning);
      const names = new Map(products.map((p) => [p.productId, p.name]));
      const alerts = open
        .sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity])
        .map((a) => ({ id: a.id, severity: a.severity, kind: a.kind, title: a.title, productId: a.productId, firstSeenAt: a.firstSeenAt }));

      const lines = [
        `Oportunidades: ${briefing.opportunities.length} · Alertas del pipeline: ${briefing.alerts.length} · Alertas de mercado abiertas: ${alerts.length}`,
        ...briefing.opportunities.slice(0, 3).map((o) => `• ${o.title}`),
        ...alerts.filter((a) => a.severity === "CRITICAL").slice(0, 3).map((a) => `🔴 ${a.title}`),
        ...briefing.nextSteps.slice(0, 3).map((s) => `→ ${s.title}`),
      ];
      const delivery = await this.deps.notifier.notify([{
        severity: alerts.some((a) => a.severity === "CRITICAL") ? "CRITICAL" : "INFO",
        title: `Briefing diario Evolvix · ${now.toISOString().slice(0, 10)}`, body: lines.join("\n"), path: "/jarvis",
      }]);
      const saved = await store.saveBriefing({ runId: run.id, generatedAt: now, trigger, briefing, alerts, delivery: { ...delivery } });
      await store.finishRun(run.id, "SUCCEEDED", clock(), { briefingId: saved.id, opportunities: briefing.opportunities.length, alerts: alerts.length, products: names.size });
      return { runId: run.id, briefingId: saved.id, openAlerts: alerts.length, notified: delivery.detail };
    } catch (e) {
      await store.finishRun(run.id, "FAILED", clock(), {}, errMsg(e));
      throw e;
    }
  }
}
