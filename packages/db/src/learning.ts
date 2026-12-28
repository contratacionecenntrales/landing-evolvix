import type { Prisma, PrismaClient } from "@prisma/client";
import { parseBulkCandidates, parseLaunchOutcomes, type LaunchParseError } from "@evolvix/connectors";
import {
  assertValidPolicy, calibratePolicy, CALIBRATION_POLICY, DEFAULT_POLICY, launchOutcomeSchema, shadowEvaluate,
  type CalibrationResult, type CandidateInput, type GatekeeperPolicy, type LaunchOutcome, type LaunchRecord,
} from "@evolvix/gatekeeper";
import { completeLaunchOutcome, type LaunchReading, type LaunchSalesPort, type LaunchTarget } from "@evolvix/ops";
import { MARKETPLACE_PROFILES, type MarketplaceId } from "@evolvix/gatekeeper";
import { getPrisma } from "./client.js";

type Env = Record<string, string | undefined>;
const json = (v: unknown) => v as Prisma.InputJsonValue;

export interface ActivePolicy {
  policy: GatekeeperPolicy;
  /** BUILTIN = the code's DEFAULT_POLICY · CALIBRATED = accepted by the CEO from a calibration. */
  source: "BUILTIN" | "CALIBRATED";
  activatedAt: Date | null;
  calibrationRunId: string | null;
  /** A stored activation that no longer applies (built on an older code policy, or unreadable). */
  stale: { version: string; baseVersion: string; reason: string } | null;
}

/**
 * The Gatekeeper policy in force (F10·E2). The latest PolicyActivation wins while it was built on the code's
 * current DEFAULT_POLICY version; when the code bumps the policy, calibrated versions stop applying (they
 * would silently undo the new code values) and the room asks for a recalibration.
 */
export async function activeGatekeeperPolicy(db: PrismaClient = getPrisma()): Promise<ActivePolicy> {
  const row = await db.policyActivation.findFirst({ orderBy: [{ activatedAt: "desc" }, { id: "desc" }] });
  const builtin: ActivePolicy = { policy: DEFAULT_POLICY, source: "BUILTIN", activatedAt: null, calibrationRunId: null, stale: null };
  if (!row || row.version === DEFAULT_POLICY.version) return { ...builtin, activatedAt: row?.activatedAt ?? null };
  if (row.baseVersion !== DEFAULT_POLICY.version) {
    return { ...builtin, stale: { version: row.version, baseVersion: row.baseVersion, reason: `La versión ${row.version} se calibró sobre ${row.baseVersion} y el código ya usa ${DEFAULT_POLICY.version}: vuelve a calibrar.` } };
  }
  try {
    const policy = row.policy as unknown as GatekeeperPolicy;
    assertValidPolicy(policy);
    return { policy, source: "CALIBRATED", activatedAt: row.activatedAt, calibrationRunId: row.calibrationRunId, stale: null };
  } catch (e) {
    return { ...builtin, stale: { version: row.version, baseVersion: row.baseVersion, reason: `La política guardada no es válida: ${e instanceof Error ? e.message : String(e)}` } };
  }
}

export interface RecordLaunchInput {
  /** Pipeline product id or its exact name. */
  product: string;
  outcome: LaunchOutcome;
  source: "MANUAL" | "CSV";
}

export class LaunchNotRecordedError extends Error {}

/** What the CEO adds to a sales reading: the TACoS (no connector gives it yet) and, optionally, the rest. */
export interface ReadingConfirmation {
  tacos: number;
  acos?: number;
  rating?: number;
  returnRate?: number;
  landedCostPerUnit?: number;
  discontinued?: boolean;
}

/** F11 · the reminders of the learning loop (Jarvis's briefing, navigation badge). */
export interface LearningNotice {
  pendingCalibration: { runId: string; version: string; changes: number; createdAt: string } | null;
  awaitingTacos: Array<{ readingId: string; trackingId: string; productId: string; name: string; marketplace: string; readAt: string;
    /** F11·E2 · TACoS read from Amazon Ads (Sponsored Products), pre-filled for the CEO; null → to type. */
    suggestedTacos?: number | null }>;
}

/**
 * Composition root of the learning loop (F10·E2): launch results, calibration runs (pure engine), shadow run of
 * the proposal over the pipeline and the CEO's decision, which activates the proposed policy version.
 */
export function createLearningRuntime(opts: { db?: PrismaClient; env?: Env; clock?: () => Date } = {}) {
  const db = opts.db ?? getPrisma();
  const env = opts.env ?? process.env;
  const clock = opts.clock ?? (() => new Date());
  const mode = env.EVOLVIX_MODE === "LIVE" ? "LIVE" : "SANDBOX";

  async function resolveProduct(ref: string) {
    const byId = await db.product.findUnique({ where: { id: ref }, select: { id: true, name: true } });
    if (byId) return byId;
    const byName = await db.product.findMany({ where: { name: { equals: ref, mode: "insensitive" } }, select: { id: true, name: true }, take: 2 });
    if (byName.length > 1) throw new LaunchNotRecordedError(`Hay varios productos llamados «${ref}»: usa su id.`);
    if (!byName[0]) throw new LaunchNotRecordedError(`No hay ningún producto «${ref}» en el pipeline.`);
    return byName[0];
  }

  /** The evaluation the go decision used: the latest one on or before the launch date (else the first one). */
  async function decisionEvaluation(productId: string, launchedAt: Date) {
    const sel = { id: true, input: true, policyVersion: true } as const;
    return (await db.gatekeeperEvaluation.findFirst({ where: { productId, evaluatedAt: { lte: launchedAt } }, orderBy: { evaluatedAt: "desc" }, select: sel }))
      ?? (await db.gatekeeperEvaluation.findFirst({ where: { productId }, orderBy: { evaluatedAt: "asc" }, select: sel }));
  }

  async function upsert(data: { productId: string | null; evaluationId: string | null; candidateId: string; name: string; input: CandidateInput; policyVersion: string | null; outcome: LaunchOutcome; source: string }) {
    const o = launchOutcomeSchema.parse(data.outcome);
    const row = {
      productId: data.productId, evaluationId: data.evaluationId, name: data.name, input: json(data.input), policyVersion: data.policyVersion, source: data.source,
      launchedAt: new Date(o.launchedAt), observedDays: o.observedDays, unitsSold: o.unitsSold, avgSellingPrice: o.avgSellingPrice, netMargin: o.netMargin, tacos: o.tacos,
      roi: o.roi ?? null, acos: o.acos ?? null, rating: o.rating ?? null, returnRate: o.returnRate ?? null, landedCostPerUnit: o.landedCostPerUnit ?? null, discontinued: o.discontinued ?? false,
    };
    return db.launchOutcome.upsert({
      where: { candidateId_marketplace: { candidateId: data.candidateId, marketplace: o.marketplace } },
      create: { candidateId: data.candidateId, marketplace: o.marketplace, ...row },
      update: row,
      select: { id: true },
    });
  }

  async function record(input: RecordLaunchInput) {
    const product = await resolveProduct(input.product.trim());
    const outcome = launchOutcomeSchema.parse(input.outcome);
    const evaluation = await decisionEvaluation(product.id, new Date(outcome.launchedAt));
    if (!evaluation) throw new LaunchNotRecordedError(`«${product.name}» no tiene ninguna evaluación del Gatekeeper: no hay predicción con la que comparar.`);
    const cand = evaluation.input as unknown as CandidateInput;
    if (!cand.markets.some((m) => m.marketplace === outcome.marketplace)) {
      throw new LaunchNotRecordedError(`La evaluación de «${product.name}» no incluye ${outcome.marketplace}: no hay predicción para ese marketplace.`);
    }
    const saved = await upsert({ productId: product.id, evaluationId: evaluation.id, candidateId: product.id, name: product.name, input: cand, policyVersion: evaluation.policyVersion, outcome, source: input.source });
    return { id: saved.id, productId: product.id, name: product.name };
  }

  /** CSV upload: every valid row is resolved against the pipeline; the rest come back with the reason. */
  async function importCsv(text: string) {
    const parsed = parseLaunchOutcomes(text);
    const errors: LaunchParseError[] = [...parsed.errors];
    let saved = 0;
    for (const r of parsed.rows) {
      try {
        await record({ product: r.product, outcome: r.outcome, source: "CSV" });
        saved += 1;
      } catch (e) {
        if (!(e instanceof LaunchNotRecordedError)) throw e;
        errors.push({ row: r.row, product: r.product, message: e.message });
      }
    }
    errors.sort((a, b) => a.row - b.row);
    return { saved, errors, unknownColumns: parsed.unknownColumns };
  }

  /** SANDBOX: the demonstration launches of the SANDBOX batch (texts read by the caller from the connectors fixtures). */
  async function loadSandbox(bulkCsv: string, launchesCsv: string) {
    const bulk = parseBulkCandidates(bulkCsv);
    const launches = parseLaunchOutcomes(launchesCsv);
    let saved = 0;
    for (const r of launches.rows) {
      const input = bulk.candidates.find((c) => c.id === r.product);
      if (!input) continue;
      await upsert({ productId: null, evaluationId: null, candidateId: input.id, name: input.product.name, input, policyVersion: DEFAULT_POLICY.version, outcome: r.outcome, source: "SANDBOX" });
      saved += 1;
    }
    return { saved, errors: launches.errors };
  }

  async function records(): Promise<LaunchRecord[]> {
    const rows = await db.launchOutcome.findMany({ orderBy: [{ candidateId: "asc" }, { marketplace: "asc" }] });
    return rows.map((r) => ({
      id: r.marketplace === (r.input as unknown as CandidateInput).primaryMarketplace ? r.candidateId : `${r.candidateId}:${r.marketplace}`,
      name: r.name,
      input: { ...(r.input as unknown as CandidateInput), id: r.candidateId },
      evaluatedPolicyVersion: r.policyVersion ?? undefined,
      outcome: {
        marketplace: r.marketplace as LaunchOutcome["marketplace"], launchedAt: r.launchedAt.toISOString(), observedDays: r.observedDays,
        unitsSold: r.unitsSold, avgSellingPrice: r.avgSellingPrice, netMargin: r.netMargin, tacos: r.tacos,
        ...(r.roi !== null ? { roi: r.roi } : {}), ...(r.acos !== null ? { acos: r.acos } : {}), ...(r.rating !== null ? { rating: r.rating } : {}),
        ...(r.returnRate !== null ? { returnRate: r.returnRate } : {}), ...(r.landedCostPerUnit !== null ? { landedCostPerUnit: r.landedCostPerUnit } : {}),
        ...(r.discontinued ? { discontinued: true } : {}),
      },
    }));
  }

  /** Latest evaluation input of every product that is not archived (the pipeline the proposal would re-score). */
  async function pipeline() {
    const products = await db.product.findMany({
      where: { stage: { not: "ARCHIVED" } },
      select: { id: true, name: true, evaluations: { orderBy: { evaluatedAt: "desc" }, take: 1, select: { input: true } } },
      orderBy: { createdAt: "asc" },
    });
    return products.filter((p) => p.evaluations[0]).map((p) => ({ id: p.id, name: p.name, input: p.evaluations[0]!.input as unknown as CandidateInput }));
  }

  /** Run the learning loop now over every recorded launch, from the policy in force. */
  async function calibrate(trigger: string) {
    const active = await activeGatekeeperPolicy(db);
    const now = clock();
    const result = calibratePolicy(await records(), { evaluatedAt: now, basePolicy: active.policy });
    const shadow = result.proposal ? shadowEvaluate(await pipeline(), active.policy, result.proposal.policy, now) : null;
    const run = await db.$transaction(async (tx) => {
      await tx.calibrationRun.updateMany({ where: { status: "PROPOSED" }, data: { status: "SUPERSEDED" } });
      return tx.calibrationRun.create({
        data: {
          status: result.proposal ? "PROPOSED" : "NO_PROPOSAL", mode, trigger, basePolicyVersion: result.basePolicyVersion,
          calibrationPolicyVersion: result.policyVersion, proposedVersion: result.proposal?.version ?? null, inputHash: result.inputHash,
          launches: result.sample.submitted, mature: result.sample.mature, result: json(result), shadow: shadow ? json(shadow) : undefined,
          createdAt: now,
        },
        select: { id: true, status: true },
      });
    });
    return { runId: run.id, status: run.status, result };
  }

  /**
   * The CEO's decision on a proposal. ACCEPT activates the proposed version for every new evaluation (form,
   * bulk analysis, sync re-evaluations, agents and Jarvis); stored evaluations keep the version they used.
   */
  async function decide(runId: string, decision: "ACCEPT" | "REJECT", note: string) {
    const run = await db.calibrationRun.findUnique({ where: { id: runId } });
    if (!run) throw new LaunchNotRecordedError(`Calibración ${runId} no encontrada.`);
    if (run.status !== "PROPOSED") throw new LaunchNotRecordedError(`La calibración ya no está pendiente (${run.status}).`);
    const result = run.result as unknown as CalibrationResult;
    const active = await activeGatekeeperPolicy(db);
    if (active.policy.version !== run.basePolicyVersion) throw new LaunchNotRecordedError(`La política en vigor cambió (${active.policy.version}) desde esta calibración (${run.basePolicyVersion}): vuelve a calibrar.`);
    const now = clock();
    if (decision === "REJECT") {
      await db.calibrationRun.update({ where: { id: runId }, data: { status: "REJECTED", decidedAt: now, decisionNote: note || null } });
      return { status: "REJECTED" as const, version: null };
    }
    const policy = result.proposal!.policy;
    assertValidPolicy(policy);
    await db.$transaction([
      db.calibrationRun.update({ where: { id: runId }, data: { status: "ACCEPTED", decidedAt: now, decisionNote: note || null } }),
      db.policyActivation.create({ data: { version: policy.version, baseVersion: DEFAULT_POLICY.version, policy: json(policy), calibrationRunId: runId, note: note || `Calibración ${runId} aceptada por el CEO.`, activatedAt: now } }),
    ]);
    return { status: "ACCEPTED" as const, version: policy.version };
  }

  /** Back to the code's policy (the history keeps every activation). */
  async function revert(note: string) {
    await db.policyActivation.create({ data: { version: DEFAULT_POLICY.version, baseVersion: DEFAULT_POLICY.version, policy: json(DEFAULT_POLICY), note: note || "Vuelta a la política del código.", activatedAt: clock() } });
    return { version: DEFAULT_POLICY.version };
  }

  async function overview() {
    const [active, launches, runs, activations] = await Promise.all([
      activeGatekeeperPolicy(db),
      db.launchOutcome.findMany({ orderBy: [{ launchedAt: "desc" }, { id: "asc" }], take: 500 }),
      db.calibrationRun.findMany({ orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 10, select: { id: true, status: true, trigger: true, basePolicyVersion: true, proposedVersion: true, launches: true, mature: true, createdAt: true, decidedAt: true, decisionNote: true } }),
      db.policyActivation.findMany({ orderBy: [{ activatedAt: "desc" }, { id: "desc" }], take: 10, select: { id: true, version: true, baseVersion: true, note: true, activatedAt: true, calibrationRunId: true } }),
    ]);
    const latest = runs[0] ? await db.calibrationRun.findUnique({ where: { id: runs[0].id } }) : null;
    return {
      mode, active, launches, runs, activations, calibrationPolicy: CALIBRATION_POLICY,
      latest: latest ? { ...latest, result: latest.result as unknown as CalibrationResult, shadow: latest.shadow as unknown as ReturnType<typeof shadowEvaluate> | null } : null,
    };
  }

  // ─── F11 · sales of the launched products ──────────────────────────────────

  /** Follow a launch: the weekly job reads its sales. Amazon and TikTok Shop only (Walmart has no sales connector yet). */
  async function track(input: { product: string; marketplace: MarketplaceId; launchedAt: Date; externalId?: string; note?: string }) {
    const product = await resolveProduct(input.product.trim());
    const channel = MARKETPLACE_PROFILES[input.marketplace]?.channel;
    if (channel !== "AMAZON" && channel !== "TIKTOK") throw new LaunchNotRecordedError(`${input.marketplace}: la lectura de ventas solo existe para Amazon y TikTok Shop; registra el resultado a mano.`);
    if (Number.isNaN(input.launchedAt.getTime()) || input.launchedAt.getTime() > clock().getTime()) throw new LaunchNotRecordedError("La fecha de lanzamiento no es válida o es futura.");
    const listing = await db.marketListing.findFirst({ where: { productId: product.id, marketplace: input.marketplace }, select: { externalId: true } });
    const externalId = input.externalId?.trim() || listing?.externalId?.trim();
    if (!externalId) throw new LaunchNotRecordedError(`«${product.name}» no tiene ${channel === "AMAZON" ? "ASIN" : "id de producto de TikTok"} en ${input.marketplace}: indícalo.`);
    const row = { externalId, launchedAt: input.launchedAt, active: true, note: input.note?.trim() || null };
    const t = await db.launchTracking.upsert({
      where: { productId_marketplace: { productId: product.id, marketplace: input.marketplace } },
      create: { productId: product.id, marketplace: input.marketplace, ...row }, update: row, select: { id: true },
    });
    return { id: t.id, productId: product.id, name: product.name, externalId };
  }

  async function untrack(trackingId: string) {
    await db.launchTracking.update({ where: { id: trackingId }, data: { active: false } });
  }

  async function launchTargets(): Promise<LaunchTarget[]> {
    const rows = await db.launchTracking.findMany({ where: { active: true }, orderBy: [{ launchedAt: "asc" }, { id: "asc" }], include: { product: { select: { name: true } } } });
    const out: LaunchTarget[] = [];
    for (const t of rows) {
      const ev = await decisionEvaluation(t.productId, t.launchedAt);
      const listing = await db.marketListing.findFirst({ where: { productId: t.productId, marketplace: t.marketplace }, select: { id: true } });
      out.push({
        trackingId: t.id, productId: t.productId, productName: t.product.name, marketplace: t.marketplace as MarketplaceId, externalId: t.externalId,
        launchedAt: t.launchedAt.toISOString(), listingId: listing?.id ?? null,
        evaluation: ev ? { evaluationId: ev.id, input: ev.input as unknown as CandidateInput, policyVersion: ev.policyVersion } : null,
      });
    }
    return out;
  }

  async function saveReading(runId: string | null, r: LaunchReading) {
    return db.salesReading.create({
      data: {
        trackingId: r.trackingId, opsRunId: runId, readAt: new Date(r.readAt), status: r.status, mode: r.mode, source: r.source,
        periodFrom: new Date(r.from), periodTo: new Date(r.to), observedDays: r.observedDays, mature: r.mature,
        units: r.units, orders: r.orders, grossRevenue: r.grossRevenue, currency: r.currency, avgSellingPrice: r.avgSellingPrice,
        netMargin: r.economics?.netMargin ?? null, roi: r.economics?.roi ?? null, evaluationId: r.evaluationId, payload: json(r),
      },
      select: { id: true },
    });
  }

  /**
   * The CEO completes a READY reading with the TACoS: it becomes the launch result (source SALES_API) compared
   * with the evaluation the reading used. Confirming a newer reading replaces the result of the same launch.
   */
  async function confirmReading(readingId: string, extra: ReadingConfirmation) {
    const row = await db.salesReading.findUnique({ where: { id: readingId }, include: { tracking: { include: { product: { select: { id: true, name: true } } } } } });
    if (!row) throw new LaunchNotRecordedError(`Lectura ${readingId} no encontrada.`);
    const reading = row.payload as unknown as LaunchReading;
    if (row.status !== "READY" || !reading.draft) throw new LaunchNotRecordedError(`La lectura no está lista (${row.status}): ${reading.problems.join(" ") || "sin borrador"}`);
    if (row.confirmedAt) throw new LaunchNotRecordedError("Esta lectura ya está confirmada.");
    if (!row.evaluationId) throw new LaunchNotRecordedError("La lectura no tiene evaluación con la que comparar.");
    const ev = await db.gatekeeperEvaluation.findUnique({ where: { id: row.evaluationId }, select: { id: true, input: true, policyVersion: true } });
    if (!ev) throw new LaunchNotRecordedError(`La evaluación ${row.evaluationId} ya no existe.`);
    let outcome: LaunchOutcome;
    try { outcome = completeLaunchOutcome(reading.draft, extra); } catch (e) {
      throw new LaunchNotRecordedError(`Valores no válidos: ${e instanceof Error ? e.message : String(e)}`);
    }
    const p = row.tracking.product;
    const saved = await upsert({ productId: p.id, evaluationId: ev.id, candidateId: p.id, name: p.name, input: ev.input as unknown as CandidateInput, policyVersion: ev.policyVersion, outcome, source: "SALES_API" });
    await db.salesReading.update({ where: { id: readingId }, data: { confirmedAt: clock(), tacos: outcome.tacos, outcomeId: saved.id } });
    return { outcomeId: saved.id, productId: p.id, name: p.name, marketplace: outcome.marketplace };
  }

  /** Calibrate only when the recorded launch results changed since the latest calibration (same input hash → nothing to do). */
  async function calibrateIfChanged(trigger: string, minHours?: number) {
    const recs = await records();
    if (!recs.length) return null;
    if (minHours) {
      const latest = await db.calibrationRun.findFirst({ orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { createdAt: true } });
      if (latest && clock().getTime() - latest.createdAt.getTime() < minHours * 3_600_000) return null;
    }
    const active = await activeGatekeeperPolicy(db);
    const probe = calibratePolicy(recs, { evaluatedAt: clock(), basePolicy: active.policy });
    const last = await db.calibrationRun.findFirst({ orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { inputHash: true } });
    if (last?.inputHash === probe.inputHash) return null;
    const r = await calibrate(trigger);
    return { runId: r.runId, status: r.status, proposed: r.result.proposal ? { version: r.result.proposal.version, changes: r.result.proposal.changes.length } : null };
  }

  const salesPort: LaunchSalesPort = { targets: launchTargets, saveReading: (runId, r) => saveReading(runId, r), calibrateIfChanged };

  /** Followed launches with their latest reading and the latest confirmed one. */
  async function salesOverview() {
    const rows = await db.launchTracking.findMany({
      orderBy: [{ active: "desc" }, { launchedAt: "desc" }, { id: "asc" }],
      include: { product: { select: { name: true } }, readings: { orderBy: [{ readAt: "desc" }, { id: "desc" }], take: 12 } },
    });
    return rows.map((t) => {
      const latest = t.readings[0] ?? null;
      const confirmed = t.readings.find((r) => r.confirmedAt) ?? null;
      return {
        id: t.id, productId: t.productId, name: t.product.name, marketplace: t.marketplace, externalId: t.externalId, launchedAt: t.launchedAt, active: t.active,
        latest: latest ? { ...latest, reading: latest.payload as unknown as LaunchReading } : null,
        confirmed: confirmed ? { id: confirmed.id, readAt: confirmed.readAt, tacos: confirmed.tacos, observedDays: confirmed.observedDays } : null,
        awaitingTacos: Boolean(latest && latest.status === "READY" && !latest.confirmedAt),
      };
    });
  }

  async function notice(): Promise<LearningNotice> {
    const [run, tracks] = await Promise.all([
      db.calibrationRun.findFirst({ where: { status: "PROPOSED" }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { id: true, proposedVersion: true, result: true, createdAt: true } }),
      salesOverview(),
    ]);
    return {
      pendingCalibration: run ? { runId: run.id, version: run.proposedVersion ?? "", changes: (run.result as unknown as CalibrationResult).proposal?.changes.length ?? 0, createdAt: run.createdAt.toISOString() } : null,
      awaitingTacos: tracks.filter((t) => t.active && t.awaitingTacos).map((t) => ({ readingId: t.latest!.id, trackingId: t.id, productId: t.productId, name: t.name, marketplace: t.marketplace, readAt: t.latest!.readAt.toISOString(), suggestedTacos: t.latest!.reading.suggestedTacos ?? null })),
    };
  }

  return {
    db, record, importCsv, loadSandbox, records, calibrate, decide, revert, overview, active: () => activeGatekeeperPolicy(db),
    track, untrack, launchTargets, saveReading, confirmReading, calibrateIfChanged, salesPort, salesOverview, notice,
  };
}
export type LearningRuntime = ReturnType<typeof createLearningRuntime>;
