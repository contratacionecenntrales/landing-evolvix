import { deriveComplianceRequirements } from "./compliance/rules.js";
import { classifyAmazonUsSizeTier } from "./finance/fee-schedules/amazon-us-fba.js";
import { MARKETPLACE_PROFILES } from "./finance/fee-schedules/marketplaces.js";
import { computeUnitEconomics, type UnitEconomics } from "./finance/unit-economics.js";
import { sha256 } from "./math/hash.js";
import { round2, round4 } from "./math/stats.js";
import { METRICS, type EvalContext } from "./metrics/index.js";
import { assertValidPolicy, DEFAULT_POLICY, type GatekeeperPolicy } from "./policy.js";
import { candidateSchema } from "./schema.js";
import type { CandidateInput, GatekeeperResult, Region, Verdict } from "./types.js";

export interface EvaluateOptions {
  /** Injected clock — the engine never reads the system time. */
  evaluatedAt: Date | string;
  policy?: GatekeeperPolicy;
}

export class GatekeeperInputError extends Error {
  constructor(public readonly issues: Array<{ path: string; message: string }>) {
    super(`Invalid candidate input: ${issues.map((i) => `${i.path}: ${i.message}`).join("; ")}`);
    this.name = "GatekeeperInputError";
  }
}

export function parseCandidate(raw: unknown): CandidateInput {
  const parsed = candidateSchema.safeParse(raw);
  if (!parsed.success) {
    throw new GatekeeperInputError(parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })));
  }
  return parsed.data as CandidateInput;
}

/**
 * Run the 12-Point Gatekeeper on one candidate. Pure & deterministic: the same input,
 * policy and `evaluatedAt` always produce a byte-identical result.
 */
export function evaluateCandidate(raw: unknown, options: EvaluateOptions): GatekeeperResult {
  const policy = options.policy ?? DEFAULT_POLICY;
  assertValidPolicy(policy);
  const input = parseCandidate(raw);

  const economics: UnitEconomics[] = input.markets.map((m) => computeUnitEconomics(input.product, input.sourcing, m, input.fx));
  const primary = economics.find((e) => e.marketplace === input.primaryMarketplace)!;
  const regions = [...new Set(input.markets.map((m) => MARKETPLACE_PROFILES[m.marketplace].region))] as Region[];
  const compliance = deriveComplianceRequirements(input.product.attributes, regions, input.legal);
  const sizeTier = classifyAmazonUsSizeTier(input.product.dimensions);

  const ctx: EvalContext = { input, policy, primary, economics, compliance, sizeTier };
  const metrics = METRICS.map((fn) => fn(ctx)).map((m) => ({ ...m, score: round4(m.score), points: round2(m.points) }));

  const knockouts = metrics.flatMap((m) => m.knockouts);
  const flags = metrics.flatMap((m) => m.flags);
  const totalScore = round2(metrics.reduce((s, m) => s + m.points, 0));
  const { verdict, reasons } = decideVerdict(totalScore, metrics, policy);

  return {
    candidateId: input.id,
    policyVersion: policy.version,
    inputHash: sha256({ input, policyVersion: policy.version }),
    evaluatedAt: new Date(options.evaluatedAt).toISOString(),
    totalScore,
    verdict,
    verdictReasons: reasons,
    metrics,
    knockouts,
    flags,
    unitEconomics: Object.fromEntries(economics.map((e) => [e.marketplace, e])),
    compliance,
  };
}

export function decideVerdict(
  totalScore: number,
  metrics: GatekeeperResult["metrics"],
  policy: GatekeeperPolicy,
): { verdict: Verdict; reasons: string[] } {
  const reasons: string[] = [];
  const knockouts = metrics.flatMap((m) => m.knockouts);
  if (knockouts.length > 0) {
    reasons.push(...knockouts.map((k) => `KNOCKOUT ${k.metric}: ${k.message}`));
    return { verdict: "REJECT", reasons };
  }
  if (totalScore < policy.verdict.reviewMinScore) {
    reasons.push(`Puntuación ${totalScore} < ${policy.verdict.reviewMinScore} (umbral de revisión).`);
    return { verdict: "REJECT", reasons };
  }
  const incomplete = metrics.filter((m) => !m.dataComplete);
  const warns = metrics.flatMap((m) => m.flags).filter((f) => f.severity === "WARN" && f.code !== "INSUFFICIENT_DATA");
  if (totalScore < policy.verdict.passMinScore) reasons.push(`Puntuación ${totalScore} entre ${policy.verdict.reviewMinScore} y ${policy.verdict.passMinScore}.`);
  for (const m of incomplete) reasons.push(`Datos incompletos en ${m.id}.`);
  for (const f of warns) reasons.push(`Alerta ${f.metric}/${f.code}: ${f.message}`);
  if (reasons.length > 0) return { verdict: "REVIEW", reasons };
  return { verdict: "PASS", reasons: [`Puntuación ${totalScore} ≥ ${policy.verdict.passMinScore}, sin knockouts ni alertas.`] };
}
