import type { Prisma, PrismaClient } from "@prisma/client";
import { parseBulkCandidates, parseLaunchOutcomes, type LaunchParseError } from "@evolvix/connectors";
import {
  assertValidPolicy, calibratePolicy, CALIBRATION_POLICY, DEFAULT_POLICY, launchOutcomeSchema, shadowEvaluate,
  type CalibrationResult, type CandidateInput, type GatekeeperPolicy, type LaunchOutcome, type LaunchRecord,
} from "@evolvix/gatekeeper";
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

  return { db, record, importCsv, loadSandbox, records, calibrate, decide, revert, overview, active: () => activeGatekeeperPolicy(db) };
}
export type LearningRuntime = ReturnType<typeof createLearningRuntime>;
