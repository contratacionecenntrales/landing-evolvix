import type { Prisma, PrismaClient } from "@prisma/client";
import {
  INTEL_POLICY, ORG, type SupplyBrief, type GrowthBrief, type ProductBrief, type Helium10Data, type IntelligenceReport, type JarvisReview, type ManagerBrief, type MissionPlan,
  type MissionRecord, type NewTask, type SwarmEvent, type SwarmStore, type TaskRecord,
} from "@evolvix/intelligence";
import type { ImportsRepo } from "./imports.js";

const json = (v: unknown) => v as Prisma.InputJsonValue;
const iso = (d: Date | null) => (d ? d.toISOString() : null);

type MissionRow = Prisma.SwarmMissionGetPayload<object>;
type TaskRow = Prisma.SwarmTaskGetPayload<object>;
type EventRow = Prisma.SwarmEventGetPayload<object>;

const toMission = (m: MissionRow): MissionRecord => ({
  id: m.id, plan: m.plan as unknown as MissionPlan, status: m.status, mode: m.mode as MissionRecord["mode"],
  createdAt: m.createdAt.toISOString(), startedAt: iso(m.startedAt), finishedAt: iso(m.finishedAt),
  review: (m.review ?? null) as JarvisReview | null, error: m.error,
});
const toTask = (t: TaskRow): TaskRecord => ({
  id: t.id, missionId: t.missionId, agentKey: t.agentKey, level: t.level as 1 | 2 | 3, parentTaskId: t.parentTaskId, status: t.status,
  progress: t.progress, message: t.message, startedAt: iso(t.startedAt), finishedAt: iso(t.finishedAt),
});
export const toEvent = (e: EventRow): SwarmEvent => ({
  id: Number(e.id), missionId: e.missionId, taskId: e.taskId, agentKey: e.agentKey, type: e.type as SwarmEvent["type"],
  at: e.at.toISOString(), data: e.data as Record<string, unknown>,
});

/** Postgres implementation of the swarm port + the queries of the War Room screens. */
export class SwarmRepo implements SwarmStore {
  constructor(private readonly db: PrismaClient, private readonly imports: ImportsRepo, private readonly runner: string = "web") {}

  // ─── SwarmStore ─────────────────────────────────────────────────────────────
  async createMission(m: Omit<MissionRecord, "id">, tasks: NewTask[]) {
    return this.db.$transaction(async (tx) => {
      const mission = await tx.swarmMission.create({
        data: {
          query: m.plan.query, niche: m.plan.niche, keywords: m.plan.keywords, markets: m.plan.markets, projectId: m.plan.projectId,
          plan: json(m.plan), status: m.status, mode: m.mode, policyVersion: INTEL_POLICY.version, runner: this.runner, createdAt: new Date(m.createdAt),
        },
      });
      const created: TaskRow[] = [];
      for (const t of tasks) {
        const parent = created.find((c) => c.agentKey === t.parentAgentKey);
        created.push(await tx.swarmTask.create({
          data: { missionId: mission.id, agentKey: t.agentKey, level: t.level, parentTaskId: parent?.id ?? null, status: t.status, progress: t.progress, message: t.message },
        }));
      }
      return { mission: toMission(mission), tasks: created.map(toTask) };
    });
  }

  async loadMission(id: string) {
    const m = await this.db.swarmMission.findUnique({ where: { id }, include: { tasks: true } });
    return m ? { mission: toMission(m), tasks: m.tasks.map(toTask) } : null;
  }

  async updateMission(id: string, patch: Partial<Omit<MissionRecord, "id" | "plan">>) {
    await this.db.swarmMission.update({
      where: { id },
      data: {
        ...(patch.status ? { status: patch.status } : {}),
        ...(patch.startedAt !== undefined ? { startedAt: patch.startedAt ? new Date(patch.startedAt) : null } : {}),
        ...(patch.finishedAt !== undefined ? { finishedAt: patch.finishedAt ? new Date(patch.finishedAt) : null } : {}),
        ...(patch.review !== undefined ? { review: patch.review ? json(patch.review) : undefined } : {}),
        ...(patch.error !== undefined ? { error: patch.error } : {}),
      },
    });
  }

  async updateTask(id: string, patch: Partial<Pick<TaskRecord, "status" | "progress" | "message" | "startedAt" | "finishedAt">>) {
    await this.db.swarmTask.update({
      where: { id },
      data: {
        ...(patch.status ? { status: patch.status } : {}),
        ...(patch.progress !== undefined ? { progress: patch.progress } : {}),
        ...(patch.message !== undefined ? { message: patch.message } : {}),
        ...(patch.startedAt !== undefined ? { startedAt: patch.startedAt ? new Date(patch.startedAt) : null } : {}),
        ...(patch.finishedAt !== undefined ? { finishedAt: patch.finishedAt ? new Date(patch.finishedAt) : null } : {}),
      },
    });
  }

  async appendEvent(e: Omit<SwarmEvent, "id">) {
    const row = await this.db.swarmEvent.create({
      data: { missionId: e.missionId, taskId: e.taskId, agentKey: e.agentKey, type: e.type, at: new Date(e.at), data: json(e.data) },
    });
    return toEvent(row);
  }

  async saveReport(missionId: string, taskId: string, r: IntelligenceReport) {
    await this.db.intelligenceReport.create({
      data: { missionId, taskId, agentKey: r.agentKey, kind: r.kind, mode: r.mode, policyVersion: r.policyVersion, inputHash: r.inputHash,
        itemCount: r.items.length, findingCount: r.findings.length, report: json(r) },
    });
  }

  async saveBrief(missionId: string, taskId: string, b: ManagerBrief) {
    await this.db.managerBrief.create({
      data: { missionId, taskId, managerKey: b.managerKey, headline: b.headline, policyVersion: b.policyVersion, inputHash: b.inputHash, brief: json(b) },
    });
  }

  // ─── Helium 10 for the Hunter ────────────────────────────────────────────────
  helium10 = async (projectId: string): Promise<Helium10Data | null> => {
    const project = await this.db.researchProject.findUnique({ where: { id: projectId }, select: { name: true, establishedBrands: true } });
    if (!project) return null;
    const rows = await this.imports.activeRows(projectId);
    if (!rows.XRAY && !rows.CEREBRO && !rows.MAGNET) return null;
    return {
      projectName: project.name, establishedBrands: project.establishedBrands,
      ...(rows.XRAY ? { xray: rows.XRAY } : {}), ...(rows.CEREBRO ? { cerebro: rows.CEREBRO } : {}), ...(rows.MAGNET ? { magnet: rows.MAGNET } : {}),
    };
  };

  // ─── Org chart ───────────────────────────────────────────────────────────────
  /** Mirrors the code org chart (source of truth) into AgentHierarchy; bosses first. */
  async syncHierarchy() {
    for (const n of [...ORG].sort((a, b) => b.level - a.level)) {
      const data = { name: n.name, level: n.level, role: n.role, title: n.title, department: n.department, reportsTo: n.reportsTo, scope: n.scope, swarm: n.swarm };
      await this.db.agentHierarchy.upsert({ where: { key: n.key }, create: { key: n.key, ...data }, update: data });
    }
    return ORG.length;
  }

  hierarchy() {
    return this.db.agentHierarchy.findMany({ orderBy: [{ level: "desc" }, { key: "asc" }] });
  }

  // ─── War Room queries ────────────────────────────────────────────────────────
  listMissions(limit = 20) {
    return this.db.swarmMission.findMany({
      orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: limit,
      select: { id: true, query: true, niche: true, keywords: true, markets: true, status: true, mode: true, createdAt: true, finishedAt: true, projectId: true },
    });
  }

  latestMissionId() {
    return this.db.swarmMission.findFirst({ orderBy: { createdAt: "desc" }, select: { id: true } }).then((m) => m?.id ?? null);
  }

  /** Mission + tasks + persisted events (the screen replays them, then streams the rest). */
  async missionView(id: string) {
    const m = await this.db.swarmMission.findUnique({
      where: { id },
      include: {
        tasks: true,
        reports: { select: { id: true, agentKey: true, kind: true, itemCount: true, findingCount: true, inputHash: true, createdAt: true } },
        briefs: { orderBy: { createdAt: "desc" }, take: 1 },
        project: { select: { id: true, name: true } },
      },
    });
    if (!m) return null;
    const events = await this.db.swarmEvent.findMany({ where: { missionId: id }, orderBy: { id: "asc" } });
    return {
      mission: toMission(m), mode: m.mode, runner: m.runner, project: m.project,
      tasks: m.tasks.map(toTask), reports: m.reports,
      brief: (m.briefs[0]?.brief ?? null) as ManagerBrief | null,
      events: events.map(toEvent),
    };
  }

  /** Events after a cursor (SSE): one mission, or every mission when missionId is null. */
  async eventsAfter(afterId: number, missionId: string | null, limit = 500): Promise<SwarmEvent[]> {
    const rows = await this.db.swarmEvent.findMany({
      where: { id: { gt: BigInt(afterId) }, ...(missionId ? { missionId } : {}) }, orderBy: { id: "asc" }, take: limit,
    });
    return rows.map(toEvent);
  }

  async lastEventId(): Promise<number> {
    const e = await this.db.swarmEvent.findFirst({ orderBy: { id: "desc" }, select: { id: true } });
    return e ? Number(e.id) : 0;
  }

  /** Latest successful report of a kind (Radar: TikTok + Meta), with its mission. */
  async latestReport(kind: string, missionId?: string) {
    const r = await this.db.intelligenceReport.findFirst({
      where: { kind, ...(missionId ? { missionId } : {}) }, orderBy: { createdAt: "desc" },
      include: { mission: { select: { id: true, query: true, createdAt: true, mode: true } } },
    });
    return r ? { report: r.report as unknown as IntelligenceReport, mission: r.mission } : null;
  }

  async briefOf(missionId: string) {
    const b = await this.db.managerBrief.findFirst({ where: { missionId }, orderBy: { createdAt: "desc" } });
    return b ? (b.brief as unknown as ManagerBrief) : null;
  }

  /** Factory offer by id inside the mission's factory report (prefill of the 12-point form). */
  async reportItem(missionId: string, kind: string, itemId: string) {
    const r = await this.db.intelligenceReport.findFirst({ where: { missionId, kind }, orderBy: { createdAt: "desc" } });
    const items = ((r?.report as unknown as IntelligenceReport | undefined)?.items ?? []) as Array<{ id: string }>;
    return items.find((i) => i.id === itemId) ?? null;
  }

  // ─── Command Center (Pantalla 1) ─────────────────────────────────────────────
  /** What Jarvis sees of the latest missions: the Manager's headline and its own proposals (MissionPort.recent). */
  async missionDigests(limit = 3) {
    const ms = await this.db.swarmMission.findMany({
      orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: limit,
      include: { briefs: { orderBy: { createdAt: "desc" }, take: 1, select: { headline: true, brief: true } } },
    });
    return ms.map((m) => {
      const brief = (m.briefs[0]?.brief ?? null) as ManagerBrief | null;
      const review = (m.review ?? null) as JarvisReview | null;
      return {
        missionId: m.id, query: m.query, status: m.status, createdAt: m.createdAt.toISOString(),
        briefHeadline: m.briefs[0]?.headline ?? null, headline: review?.headline ?? m.error ?? null,
        opportunities: brief?.opportunities.length ?? 0, conflicts: brief?.conflicts.length ?? 0,
        proposals: review?.proposals ?? [],
      };
    });
  }

  /**
   * Kanban of swarm opportunities: the latest missions with a brief, newest card per opportunity key,
   * each in the column of the CEO's latest decision (any mission) or, if undecided, of Jarvis' proposal.
   */
  async opportunityBoard(missionLimit = 4) {
    const ms = await this.db.swarmMission.findMany({
      where: { status: { in: ["SUCCEEDED", "PARTIAL"] } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: missionLimit,
      include: { briefs: { orderBy: { createdAt: "desc" }, take: 1 } },
    });
    const cards = new Map<string, {
      missionId: string; missionQuery: string; missionAt: string; opportunity: ManagerBrief["opportunities"][number];
      proposal: JarvisReview["proposals"][number] | null;
    }>();
    for (const m of ms) {
      const brief = (m.briefs[0]?.brief ?? null) as ManagerBrief | null;
      if (!brief) continue;
      const review = (m.review ?? null) as JarvisReview | null;
      for (const o of brief.opportunities) {
        if (cards.has(o.key)) continue; // newest mission first
        cards.set(o.key, { missionId: m.id, missionQuery: m.query, missionAt: m.createdAt.toISOString(), opportunity: o, proposal: review?.proposals.find((p) => p.opportunityKey === o.key) ?? null });
      }
    }
    const decisions = cards.size ? await this.db.opportunityDecision.findMany({
      where: { opportunityKey: { in: [...cards.keys()] } }, orderBy: [{ decidedAt: "desc" }, { id: "desc" }],
      include: { project: { select: { id: true, name: true } } },
    }) : [];
    const latest = new Map<string, (typeof decisions)[number]>();
    for (const d of decisions) if (!latest.has(d.opportunityKey)) latest.set(d.opportunityKey, d);
    return [...cards.values()].map((c) => {
      const d = latest.get(c.opportunity.key) ?? null;
      return {
        ...c,
        decision: d ? { id: d.id, action: d.action, note: d.note, decidedAt: d.decidedAt.toISOString(), project: d.project } : null,
      };
    }).sort((a, b) => b.opportunity.score - a.opportunity.score);
  }

  /** The CEO's decision on an opportunity of a mission's brief (validated against the brief). */
  async decideOpportunity(input: { missionId: string; opportunityKey: string; action: "APPROVE" | "MORE_DATA" | "DISCARD"; note?: string | null; projectId?: string | null; decidedAt: Date }) {
    const brief = await this.briefOf(input.missionId);
    const o = brief?.opportunities.find((x) => x.key === input.opportunityKey);
    if (!o) throw new Error("Oportunidad no encontrada en el Executive Brief de la misión.");
    const m = await this.db.swarmMission.findUnique({ where: { id: input.missionId }, select: { review: true } });
    const proposed = ((m?.review ?? null) as JarvisReview | null)?.proposals.find((p) => p.opportunityKey === o.key)?.action ?? null;
    return this.db.opportunityDecision.create({
      data: { missionId: input.missionId, opportunityKey: o.key, name: o.name, action: input.action, proposedAction: proposed, score: o.score,
        note: input.note ?? null, projectId: input.projectId ?? null, decidedAt: input.decidedAt },
    });
  }

  /** Level 2 summaries for the Command Center: Market Intelligence (latest brief), Product & Supply and Growth & Launch (Jarvis runs). */
  async managerSummaries() {
    const [mb, runs] = await Promise.all([
      this.db.managerBrief.findFirst({ orderBy: { createdAt: "desc" }, include: { mission: { select: { id: true, query: true, status: true, createdAt: true } } } }),
      this.db.agentRun.findMany({ where: { agent: "JARVIS", status: "SUCCEEDED" }, orderBy: { startedAt: "desc" }, take: 40, select: { id: true, startedAt: true, output: true } }),
    ]);
    const supply: Array<SupplyBrief & { runId: string }> = [];
    const growth: Array<GrowthBrief & { runId: string }> = [];
    for (const r of runs) {
      for (const b of ((r.output as { briefs?: ProductBrief[] } | null)?.briefs ?? [])) {
        // briefs stored before Growth existed carry no other managerKey: they are supply briefs
        if (b.managerKey === "HEAD_GROWTH") { if (!growth.some((x) => x.evaluationId === b.evaluationId)) growth.push({ ...b, runId: r.id }); }
        else if (!supply.some((x) => x.evaluationId === b.evaluationId)) supply.push({ ...b, runId: r.id });
      }
    }
    const brief = (mb?.brief ?? null) as ManagerBrief | null;
    return {
      market: mb && brief ? {
        mission: { ...mb.mission, createdAt: mb.mission.createdAt.toISOString() }, headline: mb.headline,
        opportunities: brief.opportunities.length, conflicts: brief.conflicts.length, noise: brief.noise.dropped,
        sources: brief.sources,
      } : null,
      supply: supply.slice(0, 5),
      growth: growth.slice(0, 5),
    };
  }
}

