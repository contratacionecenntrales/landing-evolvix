import { DEFAULT_POLICY } from "../src/policy.js";
import { SILICONE_CONTAINERS } from "../src/sandbox/candidates.js";
import type { CandidateInput } from "../src/types.js";
import { evaluateCandidate } from "../src/engine.js";

export const AT = "2026-12-06T00:00:00.000Z";

/** Deep-cloned baseline candidate with an optional mutator. */
export function candidate(mutate?: (c: CandidateInput) => void): CandidateInput {
  const c = structuredClone(SILICONE_CONTAINERS);
  mutate?.(c);
  return c;
}

export function evaluate(mutate?: (c: CandidateInput) => void, policy = DEFAULT_POLICY) {
  return evaluateCandidate(candidate(mutate), { evaluatedAt: AT, policy });
}

export function metric(result: ReturnType<typeof evaluate>, id: string) {
  const m = result.metrics.find((x) => x.id === id);
  if (!m) throw new Error(`metric ${id} not found`);
  return m;
}
