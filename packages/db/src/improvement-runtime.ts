/**
 * F14 · Mejora continua over the database: gathers the facts for `auditImprovements` (pure, in @evolvix/ops),
 * reconciles the backlog (one finding per key) and notifies new HIGH findings (webhook, LIVE only).
 * Reads the system's own tables only: it never calls external sources, the LLM or changes the pipeline.
 */
import {
  auditImprovements, createNotifier, IMPROVEMENT_POLICY, reconcileImprovements,
  type ForecastField, type ImprovementFacts, type ImprovementFinding, type ImprovementStatus, type Notifier,
} from "@evolvix/ops";
import type { Prisma, PrismaClient } from "@prisma/client";
import { getPrisma } from "./client.js";

type Env = Record<string, string | undefined>;
const FIELDS: ForecastField[] = ["netMargin", "roi", "price", "acos", "returnRate", "landed"];

/** First line of an error, without connection strings, short. */
function shortError(e: string | null | undefined): string | null {
  if (!e) return null;
  const line = e.split("\n").map((l) => l.trim()).find(Boolean) ?? "";
  return line.replace(/postgres(ql)?:\/\/\S+/g, "postgresql://…").replace(/(token|key|secret)=\S+/gi, "$1=…").slice(0, 140) || null;
}
function mostCommon(values: Array<string | null>): string | null {
  const counts = new Map<string, number>();
  for (const v of values) if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
}

export interface ImprovementAuditResult {
  runId: string;
  found: number;
  created: number;
  reopened: number;
  resolved: number;
  findings: ImprovementFinding[];
  notified: string | null;
}

export function createImprovementRuntime(opts: { db?: PrismaClient; env?: Env; clock?: () => Date; notifier?: Notifier } = {}) {
  const db = opts.db ?? getPrisma();
  const env = opts.env ?? process.env;
  const clock = opts.clock ?? (() => new Date());
  const notifier = opts.notifier ?? createNotifier(env);
  const mode: "LIVE" | "SANDBOX" = env.EVOLVIX_MODE === "LIVE" ? "LIVE" : "SANDBOX";
  const policy = IMPROVEMENT_POLICY;

  async function facts(now: Date): Promise<ImprovementFacts> {
    const since = new Date(now.getTime() - policy.windowDays * 86_400_000);

    const runs = await db.agentRun.findMany({
      where: { startedAt: { gte: since }, status: { in: ["SUCCEEDED", "FAILED"] } },
      select: { agent: true, status: true, error: true },
    });
    const byAgent = new Map<string, { total: number; failed: number; errors: Array<string | null> }>();
    for (const r of runs) {
      const a = byAgent.get(r.agent) ?? { total: 0, failed: 0, errors: [] };
      a.total++;
      if (r.status === "FAILED") { a.failed++; a.errors.push(shortError(r.error)); }
      byAgent.set(r.agent, a);
    }

    const tasks = await db.swarmTask.findMany({
      where: { mission: { createdAt: { gte: since } }, status: { in: ["SUCCEEDED", "FAILED"] }, level: 1 },
      select: { agentKey: true, status: true, message: true },
    });
    const bySource = new Map<string, { total: number; failed: number; contract: number; errors: Array<string | null> }>();
    for (const t of tasks) {
      const s = bySource.get(t.agentKey) ?? { total: 0, failed: 0, contract: 0, errors: [] };
      s.total++;
      if (t.status === "FAILED") {
        s.failed++;
        if (/^Contrato de datos/i.test(t.message ?? "")) s.contract++;
        s.errors.push(shortError(t.message));
      }
      bySource.set(t.agentKey, s);
    }

    const readiness = await db.readinessCheck.findMany({ orderBy: [{ key: "asc" }, { checkedAt: "desc" }], distinct: ["key"] });

    const lastCal = await db.calibrationRun.findFirst({ orderBy: { createdAt: "desc" } });
    const fc = (lastCal?.result as { forecast?: Record<string, { bias: number | null }> } | null)?.forecast;
    const pending = await db.calibrationRun.findFirst({ where: { status: "PROPOSED" }, orderBy: { createdAt: "desc" } });

    const active = await db.alert.findMany({
      where: { status: { in: ["OPEN", "ACKNOWLEDGED"] } },
      select: { key: true, kind: true, title: true, occurrences: true, severity: true, status: true, firstSeenAt: true, stateful: true },
    });
    // episodes of each active state alert: every row of its key (one per time it opened)
    const statefulKeys = active.filter((a) => a.stateful && a.occurrences >= 2).map((a) => a.key);
    const episodes = new Map((statefulKeys.length ? await db.alert.groupBy({ by: ["key"], where: { key: { in: statefulKeys } }, _count: { _all: true } }) : [])
      .map((g) => [g.key, g._count._all]));

    const ops = await db.opsRun.findMany({ where: { startedAt: { gte: since }, status: { not: "RUNNING" } }, orderBy: { startedAt: "asc" }, select: { kind: true, status: true, error: true } });
    const byJob = new Map<string, { total: number; failed: number; last: string | null }>();
    for (const r of ops) {
      const j = byJob.get(r.kind) ?? { total: 0, failed: 0, last: null };
      j.total++;
      if (r.status === "FAILED") { j.failed++; j.last = shortError(r.error); }
      byJob.set(r.kind, j);
    }

    const products = await db.product.findMany({
      where: { stage: { notIn: ["REJECTED", "ARCHIVED"] } },
      select: {
        id: true, name: true, stage: true,
        evaluations: { orderBy: { evaluatedAt: "desc" }, take: 1, select: { evaluatedAt: true, metrics: { select: { metricId: true, dataComplete: true } } } },
      },
      orderBy: { name: "asc" },
    });
    const missingByMetric: Record<string, number> = {};
    let latest = 0;
    const stale: ImprovementFacts["evaluations"]["stale"] = [];
    const staleBefore = now.getTime() - policy.staleEvaluationDays * 86_400_000;
    for (const p of products) {
      const ev = p.evaluations[0];
      if (ev) {
        latest++;
        for (const m of ev.metrics) if (!m.dataComplete) missingByMetric[m.metricId] = (missingByMetric[m.metricId] ?? 0) + 1;
      }
      if ((policy.activeStages as readonly string[]).includes(p.stage) && (!ev || ev.evaluatedAt.getTime() < staleBefore)) {
        stale.push({ productId: p.id, name: p.name, stage: p.stage, evaluatedAt: ev?.evaluatedAt.toISOString() ?? null });
      }
    }

    const trackings = await db.launchTracking.findMany({
      where: { active: true },
      select: { id: true, marketplace: true, product: { select: { name: true } }, readings: { orderBy: { readAt: "desc" }, take: 1, select: { status: true, readAt: true, confirmedAt: true, payload: true } } },
      orderBy: { createdAt: "asc" },
    });
    const notReady: ImprovementFacts["sales"]["notReady"] = [];
    const awaitingTacos: ImprovementFacts["sales"]["awaitingTacos"] = [];
    for (const t of trackings) {
      const r = t.readings[0];
      if (!r) continue;
      if (r.status !== "READY") {
        const problems = (r.payload as { problems?: string[]; error?: string } | null);
        notReady.push({ trackingId: t.id, product: t.product.name, marketplace: t.marketplace, status: r.status, reason: problems?.problems?.[0] ?? shortError(problems?.error) ?? null });
      } else if (!r.confirmedAt) {
        awaitingTacos.push({ trackingId: t.id, product: t.product.name, marketplace: t.marketplace, readAt: r.readAt.toISOString() });
      }
    }

    return {
      mode, now: now.toISOString(),
      agents: [...byAgent.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([agent, a]) => ({ agent, total: a.total, failed: a.failed, topError: mostCommon(a.errors) })),
      swarm: [...bySource.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([agentKey, s]) => ({ agentKey, total: s.total, failed: s.failed, contractFailures: s.contract, topError: mostCommon(s.errors) })),
      readiness: readiness.map((r) => ({ key: r.key, status: r.status, summary: r.summary, checkedAt: r.checkedAt.toISOString() })),
      forecast: lastCal && fc ? { calibrationId: lastCal.id, mature: lastCal.mature, bias: Object.fromEntries(FIELDS.map((f) => [f, fc[f]?.bias ?? null])) } : null,
      calibrationPending: pending ? { id: pending.id, createdAt: pending.createdAt.toISOString() } : null,
      alerts: {
        recurring: active.filter((a) => a.occurrences >= 2).map((a) => ({
          key: a.key, kind: a.kind, title: a.title, occurrences: a.occurrences,
          ...(a.stateful ? { stateful: true, episodes: episodes.get(a.key) ?? 1 } : {}),
        })),
        openCritical: active.filter((a) => a.severity === "CRITICAL" && a.status === "OPEN").map((a) => ({ key: a.key, kind: a.kind, title: a.title, firstSeenAt: a.firstSeenAt.toISOString() })),
      },
      jobs: [...byJob.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([kind, j]) => ({ kind, total: j.total, failed: j.failed, lastError: j.last })),
      evaluations: { latest, missingByMetric, stale },
      sales: { notReady, awaitingTacos },
    };
  }

  /** One audit: gather → audit → reconcile the backlog → notify new HIGH findings. Never throws past the run record. */
  async function audit(trigger: string): Promise<ImprovementAuditResult> {
    const startedAt = clock();
    const run = await db.improvementRun.create({ data: { trigger, mode, status: "RUNNING", policyVersion: policy.version, startedAt } });
    try {
      const findings = auditImprovements(await facts(startedAt), policy);
      const existing = await db.improvementFinding.findMany({ select: { key: true, status: true } });
      const plan = reconcileImprovements(existing.map((e) => ({ key: e.key, status: e.status as ImprovementStatus })), findings);
      const now = clock();
      const fields = (f: ImprovementFinding) => ({
        rule: f.rule, area: f.area, kind: f.kind, severity: f.severity, priority: f.priority, title: f.title, detail: f.detail,
        recommendation: f.recommendation, owner: f.owner, href: f.href, evidence: f.evidence as Prisma.InputJsonValue, policyVersion: policy.version,
      });
      await db.$transaction([
        ...plan.create.map((f) => db.improvementFinding.create({ data: { key: f.key, ...fields(f), firstSeenAt: now, lastSeenAt: now } })),
        ...plan.refresh.map(({ finding: f, reopen }) => db.improvementFinding.update({
          where: { key: f.key },
          data: { ...fields(f), lastSeenAt: now, ...(reopen ? { status: "OPEN", resolvedAt: null, decidedAt: null, decisionNote: null, occurrences: { increment: 1 } } : {}) },
        })),
        ...(plan.resolve.length ? [db.improvementFinding.updateMany({ where: { key: { in: plan.resolve } }, data: { status: "RESOLVED", resolvedAt: now } })] : []),
      ]);
      const reopened = plan.refresh.filter((r) => r.reopen).length;
      const fresh = [...plan.create, ...plan.refresh.filter((r) => r.reopen).map((r) => r.finding)].filter((f) => f.severity === "HIGH");
      const sent = fresh.length
        ? await notifier.notify(fresh.map((f) => ({ severity: "WARNING" as const, title: `Mejora continua: ${f.title}`, body: f.recommendation, path: "/mejora-continua" }))).catch((e: unknown) => ({ detail: e instanceof Error ? e.message : String(e) }))
        : null;
      await db.improvementRun.update({ where: { id: run.id }, data: { status: "SUCCEEDED", found: findings.length, created: plan.create.length, reopened, resolved: plan.resolve.length, finishedAt: clock() } });
      return { runId: run.id, found: findings.length, created: plan.create.length, reopened, resolved: plan.resolve.length, findings, notified: sent?.detail ?? null };
    } catch (e) {
      await db.improvementRun.update({ where: { id: run.id }, data: { status: "FAILED", error: shortError(e instanceof Error ? e.message : String(e)), finishedAt: clock() } });
      throw e;
    }
  }

  /** The room: the backlog by priority (closed ones last), the last audits and the counters. */
  async function overview() {
    const [findings, runs] = await Promise.all([
      db.improvementFinding.findMany({ orderBy: [{ priority: "desc" }, { key: "asc" }] }),
      db.improvementRun.findMany({ orderBy: { startedAt: "desc" }, take: 8 }),
    ]);
    const order: Record<string, number> = { OPEN: 0, ACCEPTED: 1, DISMISSED: 2, RESOLVED: 3 };
    findings.sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9) || b.priority - a.priority || a.key.localeCompare(b.key));
    const live = findings.filter((f) => f.status === "OPEN" || f.status === "ACCEPTED");
    return {
      policy: { version: policy.version, everyMinutes: policy.everyMinutes, windowDays: policy.windowDays },
      mode,
      counts: {
        open: findings.filter((f) => f.status === "OPEN").length,
        accepted: findings.filter((f) => f.status === "ACCEPTED").length,
        dismissed: findings.filter((f) => f.status === "DISMISSED").length,
        resolved: findings.filter((f) => f.status === "RESOLVED").length,
        high: findings.filter((f) => f.status === "OPEN" && f.severity === "HIGH").length,
        code: live.filter((f) => f.kind === "CODE").length,
      },
      findings,
      runs,
      lastRun: runs[0] ?? null,
    };
  }

  /** The CEO decides: ACCEPT (do it) · DISMISS (not worth it while it lasts) · REOPEN. */
  async function decide(id: string, action: "ACCEPT" | "DISMISS" | "REOPEN", note?: string) {
    const status = action === "ACCEPT" ? "ACCEPTED" : action === "DISMISS" ? "DISMISSED" : "OPEN";
    const f = await db.improvementFinding.findUnique({ where: { id } });
    if (!f) throw new Error("Mejora no encontrada.");
    if (f.status === "RESOLVED") throw new Error("Esta mejora ya se resolvió sola: la condición desapareció.");
    return db.improvementFinding.update({ where: { id }, data: { status, decidedAt: clock(), decisionNote: note?.trim() || null } });
  }

  /** Navigation counter: open HIGH findings. */
  async function notice() {
    return db.improvementFinding.count({ where: { status: "OPEN", severity: "HIGH" } });
  }

  return { facts: () => facts(clock()), audit, overview, decide, notice, policy };
}

export type ImprovementRuntime = ReturnType<typeof createImprovementRuntime>;
