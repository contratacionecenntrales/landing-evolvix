import type { ComplianceRequirement } from "../compliance/rules.js";
import type { SizeTierResult } from "../finance/fee-schedules/amazon-us-fba.js";
import type { UnitEconomics } from "../finance/unit-economics.js";
import { clamp } from "../math/interpolate.js";
import type { GatekeeperPolicy } from "../policy.js";
import type { CandidateInput, Flag, Knockout, MetricId, MetricResult } from "../types.js";

export interface EvalContext {
  input: CandidateInput;
  policy: GatekeeperPolicy;
  /** Unit economics for the primary marketplace. */
  primary: UnitEconomics;
  economics: UnitEconomics[];
  compliance: ComplianceRequirement[];
  sizeTier: SizeTierResult;
}

export type MetricFn = (ctx: EvalContext) => MetricResult;

export interface MetricDraft {
  score: number | undefined;
  components?: Record<string, number | undefined>;
  observed?: MetricResult["observed"];
  knockouts?: Array<Omit<Knockout, "metric">>;
  flags?: Array<Omit<Flag, "metric">>;
  explanation: string;
  /** Names of required inputs that were missing. */
  missing?: string[];
}

export function finalize(id: MetricId, label: string, ctx: EvalContext, d: MetricDraft): MetricResult {
  const weight = ctx.policy.weights[id];
  const missing = d.missing ?? [];
  const dataComplete = missing.length === 0 && d.score !== undefined;
  const score = d.score === undefined ? 0 : clamp(d.score);
  const flags: Flag[] = (d.flags ?? []).map((f) => ({ ...f, metric: id }));
  if (!dataComplete) {
    flags.push({
      metric: id, code: "INSUFFICIENT_DATA", severity: "WARN",
      message: `Missing required inputs: ${missing.join(", ") || "all components"}`,
    });
  }
  const components: Record<string, number> = {};
  for (const [k, v] of Object.entries(d.components ?? {})) if (v !== undefined) components[k] = v;
  return {
    id, label, weight, score, points: weight * score, dataComplete, components,
    observed: d.observed ?? {},
    knockouts: (d.knockouts ?? []).map((k) => ({ ...k, metric: id })),
    flags,
    explanation: d.explanation,
  };
}

export const pct = (x: number, digits = 1) => `${(x * 100).toFixed(digits)}%`;
