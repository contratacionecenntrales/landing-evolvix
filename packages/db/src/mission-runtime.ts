/**
 * Mission control over the database: reads what every agent and system did (24 h), the telemetry of the last 2 h, the last
 * readings of the Brain, the Director and the heads' table, the clocks of the scheduled work and the health of the process
 * that serves the screen, and hands them to the pure `missionBoard`. Read only.
 *
 * Several screens open at once share one snapshot (computed at most once per `shareMs`), so the database load does not grow
 * with the number of viewers.
 */
import os from "node:os";
import { AUTOPILOT_POLICY, HEADS_POLICY, IMPROVEMENT_POLICY, MISSION_POLICY, MONEY_POLICY, OPS_POLICY, missionBoard, type MoneyFacts, type MoneyReadingFact, type HeadsRound as HeadsRoundBody, type HeadVote, type MissionActivity, type MissionBoard, type MissionFacts } from "@evolvix/ops";
import { ORG } from "@evolvix/intelligence";
import type { PrismaClient } from "@prisma/client";
import { getPrisma } from "./client.js";
import { createHeartbeatRuntime } from "./heartbeat-runtime.js";

type Env = Record<string, string | undefined>;
const one = (s: string | null | undefined, n = 120) => { const l = (s ?? "").split("\n")[0]!.trim(); return l.length > n ? `${l.slice(0, n - 1)}…` : l; };
const iso = (d: Date) => d.toISOString();

type Chosen = {
  productId?: string; name?: string;
  investment?: { productEur: number; ppcEur: number; launchExtrasEur: number; totalEur: number };
  scenarios?: Array<{ key: string; paybackDate?: string | null; curve?: Array<{ day: number; cumulativeEur: number }>; eur: { profit: number; peakCashNeed?: number } }>;
  prudence?: { full?: { lossProbability: number; cvarEur: number } };
} | null;

export function createMissionRuntime(opts: { db?: PrismaClient; env?: Env; clock?: () => Date; shareMs?: number } = {}) {
  const db = opts.db ?? getPrisma();
  const env = opts.env ?? process.env;
  const clock = opts.clock ?? (() => new Date());
  const shareMs = opts.shareMs ?? 1500;
  const mode = env.EVOLVIX_MODE === "LIVE" ? "LIVE" : "SANDBOX";
  const heartbeat = createHeartbeatRuntime({ db, env, clock });
  let shared: { at: number; value: Promise<MissionBoard> } | null = null;

  async function facts(): Promise<MissionFacts> {
    const now = clock();
    const t = now.getTime();
    const since = (h: number) => new Date(t - h * 3_600_000);
    const day = { gt: since(24), lte: now };
    const two = { gt: since(2), lte: now };
    const take = 500;

    const t0 = performance.now();
    await db.$queryRaw`SELECT 1`;
    const dbMs = performance.now() - t0;

    const [runs, tasks, plans, winners, sellers, threads, heads, audits, ops, brains, cycles, evals, scans, maint] = await Promise.all([
      db.agentRun.findMany({ where: { OR: [{ startedAt: day }, { status: { in: ["RUNNING", "QUEUED"] } }] }, orderBy: [{ startedAt: "desc" }, { id: "desc" }], take, select: { id: true, agent: true, status: true, task: true, startedAt: true, finishedAt: true } }),
      db.swarmTask.findMany({ where: { OR: [{ finishedAt: day }, { status: "RUNNING" }] }, orderBy: [{ id: "desc" }], take, select: { agentKey: true, status: true, message: true, startedAt: true, finishedAt: true, missionId: true } }),
      db.directorPlan.findMany({ where: { createdAt: day }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take, select: { createdAt: true, status: true, market: true, plan: true } }),
      db.winnersReport.findMany({ where: { updatedAt: day }, select: { updatedAt: true, picks: true } }),
      db.sellerIntelReport.findMany({ where: { updatedAt: day }, select: { updatedAt: true, summary: true } }),
      db.supplierThread.findMany({ where: { updatedAt: day }, orderBy: [{ updatedAt: "desc" }, { id: "desc" }], take, select: { updatedAt: true, status: true, supplier: true, platform: true } }),
      db.headsRound.findMany({ where: { createdAt: day }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take, select: { createdAt: true, yes: true, no: true, doubt: true, changes: true } }),
      db.improvementRun.findMany({ where: { startedAt: day }, orderBy: [{ startedAt: "desc" }, { id: "desc" }], take, select: { startedAt: true, status: true } }),
      db.opsRun.findMany({ where: { OR: [{ startedAt: day }, { status: "RUNNING" }] }, orderBy: [{ startedAt: "desc" }, { id: "desc" }], take, select: { kind: true, status: true, startedAt: true, finishedAt: true } }),
      db.brainCycle.findMany({ where: { createdAt: day }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take, select: { createdAt: true, progress: true, constraint: true } }),
      db.autopilotCycle.findMany({ where: { OR: [{ startedAt: day }, { status: "RUNNING" }] }, orderBy: [{ startedAt: "desc" }, { id: "desc" }], take, select: { startedAt: true, finishedAt: true, status: true, missions: true, reevaluations: true, reviews: true, decisions: true, results: true } }),
      db.gatekeeperEvaluation.findMany({ where: { evaluatedAt: day }, orderBy: [{ evaluatedAt: "desc" }, { id: "desc" }], take, select: { evaluatedAt: true, verdict: true, totalScore: true, product: { select: { name: true } } } }),
      db.catalogScan.findMany({ where: { OR: [{ createdAt: day }, { status: "RUNNING" }] }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 50, select: { id: true, createdAt: true, finishedAt: true, status: true, keywords: true } }),
      db.maintenanceRun.findMany({ where: { OR: [{ startedAt: day }, { status: "RUNNING" }] }, orderBy: [{ startedAt: "desc" }, { id: "desc" }], take, select: { startedAt: true, finishedAt: true, status: true, results: true } }),
    ]);
    // Equipos por mercado: the squads' missions, from the autopilot cycles' results (one activity per mission launched)
    const squadMissions = cycles.flatMap((c) => ((c.results ?? []) as Array<{ kind?: string; squad?: string; status?: string; target?: string; missionId?: string }>)
      .filter((r) => r.kind === "MISSION" && r.squad).map((r) => ({ at: c.finishedAt ?? c.startedAt, r })));

    const okOf = (s: string) => (s === "SUCCEEDED" ? true : s === "FAILED" ? false : s === "PARTIAL" ? true : null);
    const activity: MissionActivity[] = [
      ...runs.map((r) => ({
        source: `RUN:${r.agent}`, at: iso(r.finishedAt ?? r.startedAt), ok: okOf(r.status), running: r.status === "RUNNING" || r.status === "QUEUED",
        text: `${r.status === "RUNNING" ? "Trabajando" : r.status === "QUEUED" ? "En cola" : r.status === "FAILED" ? "Falló" : "Entregó"} · ${one(r.task, 100)}`, href: `/agentes/${r.id}`,
      })),
      ...tasks.map((x) => ({
        source: `TASK:${x.agentKey}`, at: iso(x.finishedAt ?? x.startedAt ?? now), ok: okOf(x.status), running: x.status === "RUNNING",
        text: one(x.message) || (x.status === "RUNNING" ? "Trabajando en la misión" : x.status === "FAILED" ? "Falló" : "Tarea completada"), href: `/sala-de-juntas?mission=${x.missionId}`,
      })),
      ...plans.map((p) => {
        const c = (p.plan as { chosen?: Chosen } | null)?.chosen ?? null;
        return { source: "DIRECTOR", at: iso(p.createdAt), ok: null, text: `Plan ${p.market === "GLOBAL" ? "global" : p.market}: ${p.status}${c?.name ? ` · ${c.name}` : ""}`, href: "/director" };
      }),
      ...winners.map((w) => ({ source: "WINNERS", at: iso(w.updatedAt), ok: null, text: `Top 5 del día: ${((w.picks as { picks?: unknown[] } | null)?.picks ?? []).length} elegido(s)`, href: "/ganadores" })),
      ...sellers.map((s) => {
        const sm = (s.summary ?? {}) as { sellers?: number; niches?: number };
        return { source: "SELLERS", at: iso(s.updatedAt), ok: null, text: `Informe de vendedores: ${sm.sellers ?? "?"} vendedor(es), ${sm.niches ?? "?"} nicho(s)`, href: "/vendedores" };
      }),
      ...threads.map((x) => ({ source: "OUTREACH", at: iso(x.updatedAt), ok: null, text: `${x.supplier} (${x.platform}): ${x.status}`, href: "/proveedores" })),
      ...heads.map((h) => ({ source: "HEADS", at: iso(h.createdAt), ok: null, text: `Votación: ${h.yes} sí · ${h.no} no · ${h.doubt} duda · ${h.changes} cambio(s)`, href: "/responsables" })),
      ...audits.map((a) => ({ source: "IMPROVE", at: iso(a.startedAt), ok: okOf(a.status), text: `Auditoría interna ${a.status === "FAILED" ? "fallida" : "completada"}`, href: "/mejora-continua" })),
      ...ops.map((o) => ({ source: `OPS:${o.kind}`, at: iso(o.finishedAt ?? o.startedAt), ok: okOf(o.status), running: o.status === "RUNNING", text: `${o.kind.toLowerCase().replace(/_/g, " ")}: ${o.status.toLowerCase()}`, href: "/operaciones" })),
      ...brains.map((b) => ({ source: "BRAIN", at: iso(b.createdAt), ok: null, text: `Progreso ${b.progress.toFixed(1).replace(".", ",")}/100${b.constraint ? ` · cuello de botella: ${b.constraint}` : ""}`, href: "/cerebro" })),
      ...cycles.map((c) => ({ source: "AUTOPILOT", at: iso(c.finishedAt ?? c.startedAt), ok: okOf(c.status), running: c.status === "RUNNING", text: `Ciclo: ${c.missions} misión(es), ${c.reevaluations} re-evaluación(es), ${c.reviews} revisión(es), ${c.decisions} decisión(es)`, href: "/configuracion" })),
      ...squadMissions.map(({ at, r }) => ({ source: `SQUAD:${r.squad}`, at: iso(at), ok: r.status === "FAILED" ? false : r.status === "SUCCEEDED" ? true : null, text: `Misión del equipo: ${r.target ?? ""}`, href: r.missionId ? `/sala-de-juntas?mission=${r.missionId}` : "/sala-de-juntas" })),
      ...maint.flatMap((m) => {
        const res = (m.results ?? []) as Array<{ kind: string; name: string; ok: boolean | null; detail: string }>;
        return [
          { source: "MAINT", at: iso(m.finishedAt ?? m.startedAt), ok: okOf(m.status), running: m.status === "RUNNING", text: `Ronda de mantenimiento: ${res.length} comprobación(es)`, href: "/claves" },
          ...res.map((x) => ({ source: x.kind === "PROBE" ? "MAINT:PROBE" : "MAINT:READINESS", at: iso(m.finishedAt ?? m.startedAt), ok: x.ok, text: `${x.name}: ${x.detail}`.slice(0, 160), href: "/claves" })),
        ];
      }),
      ...evals.map((e) => ({ source: "EVAL", at: iso(e.evaluatedAt), ok: null, text: `${e.product?.name ?? "Producto"}: ${e.verdict} ${Number(e.totalScore).toFixed(1).replace(".", ",")}`, href: "/nichos" })),
      ...scans.map((s) => ({ source: "CATALOG", at: iso(s.finishedAt ?? s.createdAt), ok: okOf(s.status), running: s.status === "RUNNING", text: `Barrido: ${(s.keywords as string[] | null)?.slice(0, 3).join(", ") ?? ""}`, href: `/escaner/${s.id}` })),
    ];

    // telemetry: the last 2 h of raw timestamps
    const [events, messages, runs2, evals2, snaps, alertsNew, decisions, failedRuns, failedTasks, items] = await Promise.all([
      db.swarmEvent.findMany({ where: { at: two }, select: { at: true }, take: 20_000 }),
      db.agentMessage.findMany({ where: { createdAt: two, role: "tool" }, select: { createdAt: true }, take: 20_000 }),
      db.agentRun.findMany({ where: { startedAt: two }, select: { startedAt: true, tokensIn: true, tokensOut: true }, take: 20_000 }),
      db.gatekeeperEvaluation.findMany({ where: { evaluatedAt: two }, select: { evaluatedAt: true }, take: 20_000 }),
      db.marketSnapshot.findMany({ where: { observedAt: two }, select: { observedAt: true }, take: 20_000 }),
      db.alert.findMany({ where: { firstSeenAt: two }, select: { firstSeenAt: true }, take: 20_000 }),
      db.decision.findMany({ where: { decidedAt: two }, select: { decidedAt: true }, take: 20_000 }),
      db.agentRun.findMany({ where: { status: "FAILED", finishedAt: two }, select: { finishedAt: true }, take: 20_000 }),
      db.swarmTask.findMany({ where: { status: "FAILED", finishedAt: two }, select: { finishedAt: true }, take: 20_000 }),
      db.intelligenceReport.findMany({ where: { createdAt: two }, select: { createdAt: true, itemCount: true }, take: 20_000 }),
    ]);
    const channels: MissionFacts["channels"] = [
      { key: "events", label: "Eventos del enjambre", unit: "eventos", better: "NONE", times: events.map((e) => iso(e.at)) },
      { key: "tools", label: "Pasos de los agentes", unit: "llamadas", better: "NONE", times: messages.map((m) => iso(m.createdAt)) },
      { key: "runs", label: "Ejecuciones de agentes", unit: "ejecuciones", better: "NONE", times: runs2.map((r) => iso(r.startedAt)) },
      { key: "tokens", label: "Tokens de IA", unit: "tokens", better: "NONE", times: runs2.map((r) => iso(r.startedAt)), weights: runs2.map((r) => (r.tokensIn ?? 0) + (r.tokensOut ?? 0)) },
      { key: "scouted", label: "Datos leídos por los scouts", unit: "registros", better: "NONE", times: items.map((x) => iso(x.createdAt)), weights: items.map((x) => x.itemCount) },
      { key: "evaluations", label: "Evaluaciones de 12 puntos", unit: "evaluaciones", better: "NONE", times: evals2.map((e) => iso(e.evaluatedAt)) },
      { key: "market", label: "Observaciones de mercado", unit: "lecturas", better: "NONE", times: snaps.map((s) => iso(s.observedAt)) },
      { key: "decisions", label: "Decisiones", unit: "decisiones", better: "NONE", times: decisions.map((d) => iso(d.decidedAt)) },
      { key: "alerts", label: "Alertas nuevas", unit: "alertas", better: "DOWN", times: alertsNew.map((a) => iso(a.firstSeenAt)) },
      { key: "failures", label: "Fallos", unit: "fallos", better: "DOWN", times: [...failedRuns.map((r) => iso(r.finishedAt!)), ...failedTasks.map((x) => iso(x.finishedAt!))] },
    ];

    // readings: the last value and the one before it
    const [brain2, plan2, heads2, passNow, passPrev, alertsOpen, alertsCritical, active, setting, lastCycle, lastHeads, lastAudit, health, beat] = await Promise.all([
      db.brainCycle.findMany({ orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 2, select: { progress: true, createdAt: true } }),
      db.directorPlan.findMany({ where: { market: "GLOBAL" }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 2, select: { plan: true, createdAt: true, status: true } }),
      db.headsRound.findMany({ orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 2, select: { yes: true, no: true, round: true, createdAt: true } }),
      db.gatekeeperEvaluation.count({ where: { verdict: "PASS", evaluatedAt: day } }),
      db.gatekeeperEvaluation.count({ where: { verdict: "PASS", evaluatedAt: { gt: since(48), lte: since(24) } } }),
      db.alert.count({ where: { status: { in: ["OPEN", "ACKNOWLEDGED"] } } }),
      db.alert.count({ where: { status: { in: ["OPEN", "ACKNOWLEDGED"] }, severity: "CRITICAL" } }),
      db.product.count({ where: { stage: { in: ["DISCOVERED", "SCREENING", "REVIEW"] } } }),
      db.autopilotSetting.findUnique({ where: { id: "autopilot" } }),
      db.autopilotCycle.findFirst({ orderBy: [{ startedAt: "desc" }, { id: "desc" }], select: { startedAt: true } }),
      heads[0] ? Promise.resolve({ createdAt: heads[0].createdAt }) : db.headsRound.findFirst({ orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { createdAt: true } }),
      db.improvementRun.findFirst({ orderBy: [{ startedAt: "desc" }, { id: "desc" }], select: { startedAt: true } }),
      heartbeat.health().catch(() => null),
      db.workerHeartbeat.findUnique({ where: { id: "worker" } }).catch(() => null),
    ]);
    const chosen = (p?: { plan: unknown }) => (p ? ((p.plan as { chosen?: Chosen } | null)?.chosen ?? null) : null);
    const [c0, c1] = [chosen(plan2[0]), chosen(plan2[1])];
    const base = (c: Chosen) => c?.scenarios?.find((s) => s.key === "BASE")?.eur.profit ?? null;
    const at = (d?: { createdAt: Date }) => (d ? iso(d.createdAt) : null);
    const readings: MissionFacts["readings"] = [
      { key: "brain", label: "Progreso hacia la meta (Cerebro)", unit: "PTS", value: brain2[0]?.progress ?? null, previous: brain2[1]?.progress ?? null, at: at(brain2[0]), better: "UP", href: "/cerebro" },
      { key: "profit", label: "Beneficio base del plan", unit: "EUR", value: base(c0), previous: base(c1), at: at(plan2[0]), better: "UP", href: "/director" },
      { key: "loss", label: "Probabilidad de perder", unit: "PCT", value: c0?.prudence?.full?.lossProbability ?? null, previous: c1?.prudence?.full?.lossProbability ?? null, at: at(plan2[0]), better: "DOWN", href: "/director" },
      { key: "cvar", label: "Dinero en riesgo (5 % peor)", unit: "EUR", value: c0?.prudence?.full?.cvarEur ?? null, previous: c1?.prudence?.full?.cvarEur ?? null, at: at(plan2[0]), better: "DOWN", href: "/director" },
      { key: "yes", label: "Productos con sí de la mesa", unit: "N", value: heads2[0]?.yes ?? null, previous: heads2[1]?.yes ?? null, at: at(heads2[0]), better: "UP", href: "/responsables" },
      { key: "no", label: "Productos con no de la mesa", unit: "N", value: heads2[0]?.no ?? null, previous: heads2[1]?.no ?? null, at: at(heads2[0]), better: "DOWN", href: "/responsables" },
      { key: "pass", label: "PASS en 24 h (frente a las 24 h anteriores)", unit: "N", value: passNow, previous: passPrev, at: iso(now), better: "UP", href: "/nichos" },
      { key: "active", label: "Productos en estudio", unit: "N", value: active, previous: null, at: iso(now), better: "NONE", href: "/productos" },
    ];

    // go/no-go: the heads on the Director's product (or the best product of the table if there is no plan)
    const round = heads2[0]?.round as HeadsRoundBody | undefined;
    const target = round?.products.find((p) => p.productId === c0?.productId) ?? round?.products[0];
    const poll: MissionFacts["poll"] = round && target ? {
      product: target.name, productId: target.productId, at: at(heads2[0]), table: target.table as HeadVote, tableReason: target.tableReason,
      heads: target.heads.map((h) => ({ key: h.key, area: h.area, vote: h.vote, reason: h.reason })),
    } : null;

    const money = await moneyFacts(now, plan2[0]);
    const mem = process.memoryUsage();
    return {
      now: iso(now), mode,
      org: ORG.map((n) => ({ key: n.key, name: n.name, level: n.level, department: n.department, title: n.title })),
      activity, channels, readings, poll,
      clocks: {
        workerStatus: health?.status ?? null, workerStartedAt: beat ? iso(beat.startedAt) : null, workerBeatAt: beat ? iso(beat.beatAt) : null,
        lastCycleAt: lastCycle ? iso(lastCycle.startedAt) : null, cycleEveryMinutes: AUTOPILOT_POLICY.cycleEveryMinutes, autopilotPaused: setting?.paused ?? false,
        lastHeadsAt: lastHeads ? iso(lastHeads.createdAt) : null, headsEveryMinutes: HEADS_POLICY.everyMinutes,
        lastAuditAt: lastAudit ? iso(lastAudit.startedAt) : null, auditEveryMinutes: IMPROVEMENT_POLICY.everyMinutes,
      },
      alerts: { open: alertsOpen, critical: alertsCritical },
      money,
      system: { dbMs, heapMb: mem.heapUsed / 1_048_576, rssMb: mem.rss / 1_048_576, uptimeS: process.uptime(), load1: os.loadavg()[0] ?? 0, cpus: os.cpus().length },
    };
  }

  /** Sales readings of every followed launch (newest kept per launch) and the Director's global plan. */
  async function moneyFacts(now: Date, plan: { plan: unknown; createdAt: Date; status?: string } | undefined): Promise<MoneyFacts> {
    const [trackings, lastRun] = await Promise.all([
      db.launchTracking.findMany({
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: {
          id: true, productId: true, marketplace: true, launchedAt: true, product: { select: { name: true } },
          readings: { orderBy: [{ readAt: "desc" }, { id: "desc" }], take: MONEY_POLICY.series + 1 },
        },
      }),
      db.opsRun.findFirst({ where: { kind: "LAUNCH_SALES", status: { not: "RUNNING" } }, orderBy: [{ startedAt: "desc" }, { id: "desc" }], select: { startedAt: true } }),
    ]);
    type Payload = {
      economics?: { netProfit: number; landedCost: number } | null;
      advertising?: { spend: number | null; days: number; coversLaunch: boolean; tacos: number | null; acos: number | null } | null;
      inventory?: { status: string; coverageDays: number | null; stockoutOn: string | null; stock: { available: number; inbound: number } | null; suggestedOrder: { cashTotal: number | null } | null } | null;
      problems?: string[];
    };
    const reading = (r: (typeof trackings)[number]["readings"][number]): MoneyReadingFact => {
      const p = (r.payload ?? {}) as Payload;
      const inv = p.inventory;
      return {
        readAt: iso(r.readAt), status: r.status, observedDays: r.observedDays, units: r.units, orders: r.orders, grossRevenue: r.grossRevenue,
        netProfitPerUnit: p.economics?.netProfit ?? null, netMargin: r.netMargin, landedCost: p.economics?.landedCost ?? null,
        ads: p.advertising ? { spend: p.advertising.spend, days: p.advertising.days, coversLaunch: p.advertising.coversLaunch, tacos: p.advertising.tacos, acos: p.advertising.acos } : null,
        stock: inv?.stock ? { available: inv.stock.available, inbound: inv.stock.inbound, coverageDays: inv.coverageDays, stockoutOn: inv.stockoutOn, status: inv.status, reorderCash: inv.suggestedOrder?.cashTotal ?? null } : null,
        problems: p.problems ?? [],
      };
    };
    const c = plan ? ((plan.plan as { chosen?: Chosen } | null)?.chosen ?? null) : null;
    const sc = (k: string) => c?.scenarios?.find((s) => s.key === k);
    return {
      now: iso(now),
      launches: trackings.map((t) => ({
        trackingId: t.id, productId: t.productId, name: t.product.name, marketplace: t.marketplace,
        currency: t.readings[0]?.currency ?? "USD", launchedAt: iso(t.launchedAt),
        readings: [...t.readings].reverse().map(reading),
      })),
      plan: plan && c?.investment ? {
        name: c.name ?? "—", status: plan.status ?? "", at: iso(plan.createdAt),
        productEur: c.investment.productEur, ppcEur: c.investment.ppcEur, extrasEur: c.investment.launchExtrasEur, totalEur: c.investment.totalEur,
        profitBaseEur: sc("BASE")?.eur.profit ?? null, profitConservativeEur: sc("CONSERVADOR")?.eur.profit ?? null,
        peakCashEur: sc("BASE")?.eur.peakCashNeed ?? null, paybackDate: sc("BASE")?.paybackDate ?? null,
        curve: sc("BASE")?.curve ?? [],
      } : null,
      lastReadAt: lastRun ? iso(lastRun.startedAt) : null,
      everyMinutes: OPS_POLICY.schedule.launchSalesEveryMinutes,
    };
  }

  /** The board now (shared between screens for `shareMs`). */
  function snapshot(): Promise<MissionBoard> {
    const t = Date.now();
    if (shared && t - shared.at < shareMs) return shared.value;
    const value = facts().then((f) => missionBoard(f));
    shared = { at: t, value };
    value.catch(() => { if (shared?.value === value) shared = null; });
    return value;
  }

  return { snapshot, facts, policy: MISSION_POLICY };
}
export type MissionRuntime = ReturnType<typeof createMissionRuntime>;
