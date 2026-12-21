/**
 * Mesa de responsables over the database (CEO, 2026-12-21: «que los responsables propongan… cada hora sin parar qué sí y qué no»).
 *
 * round(): the pipeline as the Director reads it (latest evaluation of every product stressed with the policy in force, today's
 * Top 5 gates, the briefs to Jarvis) plus the Director's latest global plan (its chosen product's risk control and prudence) →
 * the pure `headsRound` → one `HeadsRound` row, compared with the previous one. `due()` says whether an hour has passed; the worker
 * calls `tick()` every hour, 24/7, independent of the autopilot switch. It proposes: no evaluation, no stage, no decision.
 */
import { HEADS_POLICY, headsLines, headsRound, type HeadsFact, type HeadsPolicy, type HeadsRound } from "@evolvix/ops";
import type { Prisma, PrismaClient } from "@prisma/client";
import { getPrisma } from "./client.js";
import { createDirectorRuntime } from "./director-runtime.js";

type Env = Record<string, string | undefined>;

export interface StoredHeadsRound { id: string; trigger: string; mode: string; createdAt: Date; round: HeadsRound }

export function createHeadsRuntime(opts: { db?: PrismaClient; env?: Env; clock?: () => Date; policy?: HeadsPolicy } = {}) {
  const db = opts.db ?? getPrisma();
  const env = opts.env ?? process.env;
  const clock = opts.clock ?? (() => new Date());
  const policy = opts.policy ?? HEADS_POLICY;
  const mode = env.EVOLVIX_MODE === "LIVE" ? "LIVE" : "SANDBOX";
  const director = createDirectorRuntime({ db, env, clock });

  const read = (r: { id: string; trigger: string; mode: string; createdAt: Date; round: unknown }): StoredHeadsRound =>
    ({ id: r.id, trigger: r.trigger, mode: r.mode, createdAt: r.createdAt, round: r.round as HeadsRound });

  async function latest(): Promise<StoredHeadsRound | null> {
    const r = await db.headsRound.findFirst({ orderBy: [{ createdAt: "desc" }, { id: "desc" }] });
    return r ? read(r) : null;
  }

  async function history(limit = 24) {
    const rows = await db.headsRound.findMany({ orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: limit, select: { id: true, trigger: true, createdAt: true, products: true, yes: true, no: true, doubt: true, changes: true } });
    return rows;
  }

  /** The facts of every product, as the heads read them. */
  async function facts(): Promise<HeadsFact[]> {
    const g = await director.facts();
    const plan = await director.latest("GLOBAL");
    const chosen = plan?.plan.chosen ?? null;
    return g.candidates.map((c) => {
      const h = g.heads.get(c.productId);
      return {
        productId: c.productId, name: c.name, category: c.category, stage: c.stage, marketplace: h?.marketplace ?? c.input.primaryMarketplace,
        verdict: c.verdict, totalScore: c.totalScore, knockouts: h?.knockouts ?? [], metricScores: h?.metricScores ?? {},
        netMargin: h?.netMargin ?? 0, roi: h?.roi ?? 0, robustness: c.robustness, priceCushion: c.priceCushion, costCushion: c.costCushion,
        duplicate: c.duplicate, topGate: c.topGate, briefs: h?.briefs ?? [],
        ...(chosen && chosen.productId === c.productId ? { director: {
          chosen: true, rigor: chosen.rigor?.status ?? null, prudence: chosen.prudence?.status ?? null, prudenceHeadline: chosen.prudence?.headline ?? null,
          blocker: chosen.prudence?.blockers[0] ?? chosen.rigor?.blockers[0] ?? null,
        } } : {}),
      };
    });
  }

  /** One round now (stored), compared with the previous one. */
  async function round(trigger: string) {
    const now = clock();
    const [f, prev] = await Promise.all([facts(), latest()]);
    const r = headsRound(f, now.toISOString(), prev?.round ?? null, policy);
    const row = await db.headsRound.create({
      data: {
        trigger, mode, policyVersion: policy.version, round: r as unknown as Prisma.InputJsonValue,
        products: r.summary.products, yes: r.summary.yes, no: r.summary.no, doubt: r.summary.doubt, changes: r.changes.length, createdAt: now,
      },
    });
    return { id: row.id, round: r, lines: headsLines(r) };
  }

  /** Whether the last round is older than the policy's interval (or there is none). */
  async function due(): Promise<boolean> {
    const last = await db.headsRound.findFirst({ orderBy: { createdAt: "desc" }, select: { createdAt: true } });
    return !last || clock().getTime() - last.createdAt.getTime() >= policy.everyMinutes * 60_000;
  }

  /** The worker's hourly call: a round only when it is due. */
  async function tick(trigger = "schedule") {
    return (await due()) ? round(trigger) : null;
  }

  /** A product's votes over the last rounds (newest first): how each head's opinion moved. */
  async function productHistory(productId: string, limit = 24) {
    const rows = await db.headsRound.findMany({ orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: limit, select: { createdAt: true, round: true } });
    return rows.map((r) => ({ at: r.createdAt, product: (r.round as unknown as HeadsRound).products.find((p) => p.productId === productId) ?? null })).filter((x) => x.product);
  }

  return { round, tick, due, latest, history, facts, productHistory, policy };
}
export type HeadsRuntime = ReturnType<typeof createHeadsRuntime>;
