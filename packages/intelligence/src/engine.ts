import type { IntelConnectors } from "./connectors/factory.js";
import { MISSION_SCOUTS, type MissionScout } from "./hierarchy.js";
import { jarvisReview } from "./jarvis-review.js";
import { consolidateMarketIntelligence, MANAGER_KEY, type ScoutOutcome } from "./managers/market-intelligence.js";
import { planMission } from "./plan.js";
import { INTEL_POLICY, type IntelMarket, type IntelPolicy } from "./policy.js";
import { arbitrageScout } from "./scouts/arbitrage.js";
import { errMessage, SkipScout, type Helium10Data, type Scout, type ScoutContext } from "./scouts/common.js";
import { factoryScout } from "./scouts/factory.js";
import { hunterScout } from "./scouts/hunter.js";
import { metaScout } from "./scouts/meta.js";
import { tiktokScout } from "./scouts/tiktok.js";
import type { MissionRecord, SwarmStore, TaskRecord } from "./store.js";
import type { CallTrace, JarvisReview, ManagerBrief, MissionStatus, ReportKind, SwarmEvent, SwarmEventType } from "./types.js";

export const SCOUTS: Record<MissionScout, { kind: ReportKind; run: Scout }> = {
  SCOUT_TIKTOK: { kind: "TIKTOK", run: tiktokScout },
  SCOUT_META: { kind: "META_ADS", run: metaScout },
  SCOUT_FACTORY: { kind: "FACTORY", run: factoryScout },
  SCOUT_ARBITRAGE: { kind: "ARBITRAGE", run: arbitrageScout },
  HUNTER: { kind: "HELIUM10", run: hunterScout },
};

export interface SwarmEngineDeps {
  store: SwarmStore;
  connectors: IntelConnectors;
  /** Injected clock (event times, report dates, ad longevity). */
  now: () => Date;
  helium10?: (projectId: string) => Promise<Helium10Data | null>;
  policy?: IntelPolicy;
  /** Override scouts (tests). */
  scouts?: Partial<Record<MissionScout, { kind: ReportKind; run: Scout }>>;
  /** Called after each event is persisted (in-process listeners; the SSE reads the store). */
  onEvent?: (e: SwarmEvent) => void;
}

export interface MissionResult { missionId: string; status: MissionStatus; brief: ManagerBrief | null; review: JarvisReview | null; outcomes: ScoutOutcome[] }

/**
 * SwarmEngine: the CEO's order → plan → level 1 in parallel (`Promise.allSettled`: one failing scout
 * does not stop the others) → Head of Market Intelligence → Jarvis. Every step is a persisted
 * `SwarmEvent` (ordered per mission) so any process can stream it.
 */
export class SwarmEngine {
  private readonly policy: IntelPolicy;
  private readonly scouts: Record<MissionScout, { kind: ReportKind; run: Scout }>;

  constructor(private readonly deps: SwarmEngineDeps) {
    this.policy = deps.policy ?? INTEL_POLICY;
    this.scouts = { ...SCOUTS, ...deps.scouts };
  }

  async createMission(query: string, overrides: { keywords?: string[]; markets?: IntelMarket[]; projectId?: string | null } = {}) {
    const plan = planMission(query, overrides, this.policy);
    const at = this.deps.now().toISOString();
    const base = { status: "QUEUED" as const, progress: 0, message: null, startedAt: null, finishedAt: null };
    return this.deps.store.createMission(
      { plan, status: "QUEUED", mode: this.deps.connectors.mode, createdAt: at, startedAt: null, finishedAt: null, review: null, error: null },
      [
        { ...base, agentKey: "JARVIS", level: 3, parentAgentKey: null },
        { ...base, agentKey: MANAGER_KEY, level: 2, parentAgentKey: "JARVIS" },
        ...MISSION_SCOUTS.map((k) => ({ ...base, agentKey: k, level: 1 as const, parentAgentKey: MANAGER_KEY })),
      ],
    );
  }

  async launch(query: string, overrides: Parameters<SwarmEngine["createMission"]>[1] = {}): Promise<MissionResult> {
    const { mission } = await this.createMission(query, overrides);
    return this.run(mission.id);
  }

  async run(missionId: string): Promise<MissionResult> {
    const loaded = await this.deps.store.loadMission(missionId);
    if (!loaded) throw new Error(`Misión desconocida: ${missionId}`);
    const { mission, tasks } = loaded;
    const { store, now } = this.deps;
    const task = (key: string) => tasks.find((t) => t.agentKey === key)!;

    // Events are written in order through one chain (concurrent scouts emit at the same time)
    let chain: Promise<unknown> = Promise.resolve();
    const emit = (type: SwarmEventType, t: TaskRecord | null, data: Record<string, unknown> = {}) => {
      const e = { missionId, taskId: t?.id ?? null, agentKey: t?.agentKey ?? null, type, at: now().toISOString(), data };
      const p = chain.then(() => store.appendEvent(e)).then((saved) => { this.deps.onEvent?.(saved); return saved; });
      chain = p.catch(() => undefined);
      return p;
    };
    const setTask = (t: TaskRecord, patch: Parameters<SwarmStore["updateTask"]>[1]) => { Object.assign(t, patch); chain = chain.then(() => store.updateTask(t.id, patch)).catch(() => undefined); };

    await store.updateMission(missionId, { status: "RUNNING", startedAt: now().toISOString() });
    emit("mission.started", null, { plan: mission.plan, mode: mission.mode });
    for (const t of tasks) emit("task.queued", t, { level: t.level });

    // ─── Level 1: scouts in parallel ──────────────────────────────────────────
    const outcomes = await Promise.all(MISSION_SCOUTS.map((key) => this.runScout(key, mission, task(key), emit, setTask)));

    // ─── Level 2: Head of Market Intelligence ─────────────────────────────────
    const mgr = task(MANAGER_KEY);
    let brief: ManagerBrief | null = null;
    let review: JarvisReview | null = null;
    let status: MissionStatus;
    let error: string | null = null;
    try {
      setTask(mgr, { status: "RUNNING", startedAt: now().toISOString(), progress: 0.1, message: "consolidando informes" });
      emit("task.started", mgr, { inputs: outcomes.map((o) => ({ agentKey: o.agentKey, status: o.status })) });
      if (!outcomes.some((o) => o.status === "OK")) throw new Error(`ningún scout entregó informe: ${outcomes.map((o) => `${o.agentKey}: ${o.detail ?? o.status}`).join(" · ")}`);
      const res = consolidateMarketIntelligence(outcomes, mission.plan, now(), this.policy);
      brief = res.brief;
      for (const s of res.steps) {
        if (s.type === "manager.log") emit("task.log", mgr, s.data);
        else emit(s.type, mgr, s.data);
      }
      await chain;
      await store.saveBrief(missionId, mgr.id, brief);
      setTask(mgr, { status: "SUCCEEDED", progress: 1, finishedAt: now().toISOString(), message: `${brief.opportunities.length} oportunidades · ${brief.conflicts.length} conflictos` });
      emit("brief.ready", mgr, { headline: brief.headline, opportunities: brief.opportunities.length, conflicts: brief.conflicts.length, noise: brief.noise.dropped });
      emit("task.completed", mgr, { message: brief.headline });

      // ─── Level 3: Jarvis ─────────────────────────────────────────────────────
      const jv = task("JARVIS");
      setTask(jv, { status: "RUNNING", startedAt: now().toISOString(), progress: 0.5, message: "revisando el Executive Brief" });
      emit("task.started", jv, {});
      review = jarvisReview([brief], now(), this.policy);
      for (const p of review.proposals) emit("jarvis.proposal", jv, { ...p });
      setTask(jv, { status: "SUCCEEDED", progress: 1, finishedAt: now().toISOString(), message: review.headline });
      emit("task.completed", jv, { message: review.headline });
      status = outcomes.every((o) => o.status !== "FAILED") ? "SUCCEEDED" : "PARTIAL";
    } catch (e) {
      error = errMessage(e);
      status = "FAILED";
      setTask(mgr, { status: "FAILED", finishedAt: now().toISOString(), message: error });
      emit("task.failed", mgr, { error });
      const jv = task("JARVIS");
      setTask(jv, { status: "SKIPPED", finishedAt: now().toISOString(), message: "sin Executive Brief" });
      emit("task.skipped", jv, { reason: "sin Executive Brief" });
    }
    await chain;
    await store.updateMission(missionId, { status, finishedAt: now().toISOString(), review, error });
    await emit("mission.completed", null, { status, headline: review?.headline ?? error, ...(error ? { error } : {}) });
    return { missionId, status, brief, review, outcomes };
  }

  private async runScout(
    key: MissionScout, mission: MissionRecord, t: TaskRecord,
    emit: (type: SwarmEventType, t: TaskRecord | null, data?: Record<string, unknown>) => Promise<SwarmEvent>,
    setTask: (t: TaskRecord, patch: Parameters<SwarmStore["updateTask"]>[1]) => void,
  ): Promise<ScoutOutcome> {
    const { now } = this.deps;
    const spec = this.scouts[key];
    const calls: CallTrace[] = [];
    const sources = this.deps.connectors.forRun((c) => {
      calls.push(c);
      emit("task.log", t, { message: `${c.status >= 400 || c.status === 0 ? "✕" : "·"} ${c.method} ${c.host}${c.path} ${c.status || "ERR"} · ${c.ms} ms`, call: c });
    });
    const ctx: ScoutContext = {
      agentKey: key, plan: mission.plan, now: now(), sources, calls, policy: this.policy,
      log: (message) => { emit("task.log", t, { message }); },
      progress: (fraction, message) => {
        setTask(t, { progress: Math.min(1, Math.max(0, fraction)), ...(message ? { message } : {}) });
        emit("task.progress", t, { progress: fraction, ...(message ? { message } : {}) });
      },
      ...(this.deps.helium10 ? { helium10: this.deps.helium10 } : {}),
    };
    setTask(t, { status: "RUNNING", startedAt: now().toISOString(), progress: 0.05, message: "en marcha" });
    emit("task.started", t, { mode: sources.mode });
    try {
      const report = await spec.run(ctx);
      await this.deps.store.saveReport(mission.id, t.id, report);
      const summary = `${report.stats.kept} items · ${report.findings.length} hallazgos${report.errors.length ? ` · ${report.errors.length} errores parciales` : ""}`;
      setTask(t, { status: "SUCCEEDED", progress: 1, finishedAt: now().toISOString(), message: summary });
      emit("task.completed", t, { message: summary, items: report.stats.kept, fetched: report.stats.fetched, findings: report.findings.length, calls: report.calls.length, errors: report.errors });
      emit("report.delivered", t, { to: MANAGER_KEY, kind: report.kind, findings: report.findings.map((f) => ({ severity: f.severity, title: f.title })) });
      return { agentKey: key, kind: spec.kind, status: "OK", report };
    } catch (e) {
      const message = errMessage(e);
      if (e instanceof SkipScout) {
        setTask(t, { status: "SKIPPED", progress: 1, finishedAt: now().toISOString(), message });
        emit("task.skipped", t, { reason: message });
        return { agentKey: key, kind: spec.kind, status: "SKIPPED", detail: message };
      }
      setTask(t, { status: "FAILED", finishedAt: now().toISOString(), message });
      emit("task.failed", t, { error: message });
      return { agentKey: key, kind: spec.kind, status: "FAILED", detail: message };
    }
  }
}
