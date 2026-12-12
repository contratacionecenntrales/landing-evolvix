/**
 * Live command board over the database: reads the company's own tables and hands them to the pure `liveBoard`.
 * Read only, bounded windows (2 h of swarm events, 24 h of agent runs, 14 days of evaluations), one round of queries.
 */
import { LIVE_POLICY, liveBoard, localClock, AUTOPILOT_POLICY, type FeedKind, type LiveBoard, type LiveFacts } from "@evolvix/ops";
import { ORG } from "@evolvix/intelligence";
import type { PrismaClient } from "@prisma/client";
import { getPrisma } from "./client.js";
import { createHeartbeatRuntime } from "./heartbeat-runtime.js";

type Env = Record<string, string | undefined>;

const AGENT_NAME = new Map(ORG.map((n) => [n.key, n.name] as const));
const nameOf = (k: string) => AGENT_NAME.get(k) ?? k;
const one = (s: string, n = 140) => { const l = s.split("\n")[0]!.trim(); return l.length > n ? `${l.slice(0, n - 1)}…` : l; };

export function createLiveRuntime(opts: { db?: PrismaClient; env?: Env; clock?: () => Date } = {}) {
  const db = opts.db ?? getPrisma();
  const env = opts.env ?? process.env;
  const clock = opts.clock ?? (() => new Date());
  const mode = env.EVOLVIX_MODE === "LIVE" ? "LIVE" : "SANDBOX";
  const heartbeat = createHeartbeatRuntime({ db, env, clock });

  async function snapshot(): Promise<LiveBoard> {
    const now = clock();
    const t = now.getTime();
    const since = (ms: number) => new Date(t - ms);
    const today = localClock(now.toISOString(), AUTOPILOT_POLICY.timezone).date;
    const [events, runs, evals, products, alertsOpen, alertsCritical, tasks, runningRuns, health, setting, cycles, plan, winners,
      feedEvents, feedRuns, feedAlerts, feedCycles, feedDecisions] = await Promise.all([
      db.swarmEvent.findMany({ where: { at: { gt: since(LIVE_POLICY.activity.bins * LIVE_POLICY.activity.binMinutes * 60_000), lte: now } }, select: { at: true } }),
      db.agentRun.findMany({ where: { startedAt: { gt: since(24 * 3_600_000), lte: now } }, select: { startedAt: true, status: true, tokensIn: true, tokensOut: true } }),
      db.gatekeeperEvaluation.findMany({ where: { evaluatedAt: { gt: since(14 * 86_400_000), lte: now } }, select: { evaluatedAt: true, verdict: true } }),
      db.product.findMany({ select: { stage: true } }),
      db.alert.count({ where: { status: { in: ["OPEN", "ACKNOWLEDGED"] } } }),
      db.alert.count({ where: { status: { in: ["OPEN", "ACKNOWLEDGED"] }, severity: "CRITICAL" } }),
      db.swarmTask.findMany({ where: { status: "RUNNING" }, select: { agentKey: true, message: true }, take: 20 }),
      db.agentRun.findMany({ where: { status: "RUNNING" }, select: { agent: true }, take: 20 }),
      heartbeat.health().catch(() => null),
      db.autopilotSetting.findUnique({ where: { id: "autopilot" } }),
      db.autopilotCycle.findMany({ where: { reportDate: today }, select: { startedAt: true, decisions: true } }).catch(() => []),
      db.directorPlan.findFirst({ orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { status: true, plan: true, createdAt: true } }),
      db.winnersReport.findUnique({ where: { reportDate: today }, select: { reportDate: true, picks: true } }),
      db.swarmEvent.findMany({ where: { type: { in: ["task.completed", "task.failed", "brief.ready", "jarvis.proposal", "mission.completed"] } }, orderBy: { id: "desc" }, take: 10, select: { at: true, type: true, agentKey: true, data: true, missionId: true } }),
      db.agentRun.findMany({ where: { finishedAt: { not: null } }, orderBy: [{ finishedAt: "desc" }, { id: "desc" }], take: 8, select: { id: true, agent: true, status: true, finishedAt: true, task: true } }),
      db.alert.findMany({ orderBy: [{ lastSeenAt: "desc" }, { id: "desc" }], take: 6, select: { lastSeenAt: true, severity: true, title: true } }),
      db.autopilotCycle.findMany({ orderBy: [{ startedAt: "desc" }, { id: "desc" }], take: 4, select: { startedAt: true, status: true, missions: true, reevaluations: true, reviews: true, decisions: true } }),
      db.decision.findMany({ orderBy: [{ decidedAt: "desc" }, { id: "desc" }], take: 6, select: { decidedAt: true, type: true, decidedBy: true, product: { select: { name: true } } } }),
    ]);
    const [lastCycle, missions24h, scouted, threads, sentThreads, threadFeed] = await Promise.all([
      db.autopilotCycle.findFirst({ orderBy: [{ startedAt: "desc" }, { id: "desc" }], select: { startedAt: true } }),
      db.swarmMission.count({ where: { createdAt: { gt: since(24 * 3_600_000), lte: now } } }),
      db.intelligenceReport.groupBy({ by: ["kind"], where: { createdAt: { gt: since(24 * 3_600_000), lte: now } }, _sum: { itemCount: true } }),
      db.supplierThread.groupBy({ by: ["status"], _count: { _all: true } }),
      db.supplierThread.count({ where: { lastSentAt: { not: null } } }),
      db.supplierThread.findMany({ where: { OR: [{ lastSentAt: { not: null } }, { repliedAt: { not: null } }] }, orderBy: [{ updatedAt: "desc" }, { id: "desc" }], take: 6, select: { supplier: true, platform: true, status: true, lastSentAt: true, repliedAt: true } }),
    ]);
    const items = (k: string) => scouted.find((g) => g.kind === k)?._sum.itemCount ?? 0;
    const th = (...st: string[]) => threads.filter((g) => st.includes(g.status)).reduce((n, g) => n + g._count._all, 0);

    type Chosen = { name: string; investment: { totalEur: number }; scenarios: Array<{ key: string; eur: { profit: number }; roi: number; paybackDate: string | null }> } | null;
    const chosen = (plan?.plan as { chosen?: Chosen } | null)?.chosen ?? null;
    const sc = (k: string) => chosen?.scenarios.find((s) => s.key === k);
    const picks = (winners?.picks as { picks?: unknown[] } | null)?.picks;

    const feed: LiveFacts["feed"] = [
      ...feedEvents.map((e) => {
        const d = (e.data ?? {}) as { message?: string; error?: string; headline?: string };
        const who = e.agentKey ? nameOf(e.agentKey) : "Enjambre";
        const text = e.type === "task.failed" ? `${who}: falló · ${one(d.error ?? "")}` : e.type === "mission.completed" ? "Misión del enjambre terminada" : `${who}: ${one(d.message ?? d.headline ?? ({ "jarvis.proposal": "propuesta registrada para el CEO", "brief.ready": "Executive Brief listo", "task.completed": "tarea completada" } as Record<string, string>)[e.type] ?? e.type)}`;
        return { at: e.at.toISOString(), kind: "ENJAMBRE" as FeedKind, text, href: `/sala-de-juntas?mission=${e.missionId}` };
      }),
      ...feedRuns.map((r) => ({ at: r.finishedAt!.toISOString(), kind: "AGENTE" as FeedKind, text: `${nameOf(r.agent)} ${r.status === "SUCCEEDED" ? "entregó su informe" : r.status === "FAILED" ? "falló" : r.status.toLowerCase()} · ${one(r.task, 90)}`, href: `/agentes/${r.id}` })),
      ...feedAlerts.map((a) => ({ at: a.lastSeenAt.toISOString(), kind: "ALERTA" as FeedKind, text: `${a.severity === "CRITICAL" ? "Crítica" : a.severity === "WARNING" ? "Aviso" : "Info"} · ${one(a.title)}`, href: "/alertas" })),
      ...feedCycles.map((c) => ({ at: c.startedAt.toISOString(), kind: "PILOTO" as FeedKind, text: `Ciclo del piloto ${c.status === "SUCCEEDED" ? "completado" : c.status.toLowerCase()}: ${c.missions} misión(es), ${c.reevaluations} re-evaluación(es), ${c.reviews} revisión(es), ${c.decisions} decisión(es)`, href: "/configuracion" })),
      ...threadFeed.map((x) => ({
        at: (x.repliedAt ?? x.lastSentAt)!.toISOString(), kind: "PROVEEDOR" as FeedKind, href: "/proveedores",
        text: x.repliedAt ? `${x.supplier} (${x.platform}) ${x.status === "QUOTED" ? "envió su cotización" : "respondió"}` : `Solicitud de cotización enviada a ${x.supplier} (${x.platform})`,
      })),
      ...feedDecisions.map((d) => ({ at: d.decidedAt.toISOString(), kind: "DECISION" as FeedKind, text: `${d.decidedBy}: ${d.type === "APPROVE" ? "aprueba" : d.type === "REJECT" ? "descarta" : "pide más datos de"} «${d.product?.name ?? "producto"}»`, href: "/jarvis" })),
    ];

    return liveBoard({
      now: now.toISOString(), mode,
      swarmEvents: events.map((e) => e.at.toISOString()),
      agentRuns: runs.map((r) => ({ at: r.startedAt.toISOString(), status: r.status, tokens: (r.tokensIn ?? 0) + (r.tokensOut ?? 0) })),
      evaluations: evals.map((e) => ({ at: e.evaluatedAt.toISOString(), verdict: e.verdict })),
      products: products.map((p) => ({ stage: p.stage })),
      alerts: { open: alertsOpen, critical: alertsCritical },
      running: { swarmTasks: tasks, agentRuns: runningRuns },
      org: ORG.length,
      worker: health ? { status: health.status, lastBeatAt: health.ageSeconds === null ? null : new Date(t - health.ageSeconds * 1000).toISOString() } : null,
      autopilot: setting || lastCycle ? { enabled: !(setting?.paused ?? false), delegated: setting?.delegated ?? true, lastCycleAt: lastCycle?.startedAt.toISOString() ?? null, cyclesToday: cycles.length, decisionsToday: cycles.reduce((s, c) => s + c.decisions, 0) } : null,
      director: plan ? {
        status: plan.status, product: chosen?.name ?? null, totalEur: chosen?.investment.totalEur ?? null,
        baseProfitEur: sc("BASE")?.eur.profit ?? null, conservativeProfitEur: sc("CONSERVADOR")?.eur.profit ?? null,
        baseRoi: sc("BASE")?.roi ?? null, paybackDate: sc("BASE")?.paybackDate ?? null, at: plan.createdAt.toISOString(),
      } : null,
      top5: winners ? { date: winners.reportDate, picks: picks?.length ?? 0 } : null,
      autonomy: {
        missions24h,
        scouted: { ads: items("META_ADS"), tiktok: items("TIKTOK"), factories: items("FACTORY"), marketplaces: items("ARBITRAGE") + items("HELIUM10") },
        suppliers: { shortlisted: th("READY", "SENT", "FOLLOWED_UP", "REPLIED", "QUOTED", "CLOSED"), contacted: sentThreads, replied: th("REPLIED", "QUOTED"), quoted: th("QUOTED") },
      },
      feed,
    });
  }

  return { snapshot };
}
export type LiveRuntime = ReturnType<typeof createLiveRuntime>;
